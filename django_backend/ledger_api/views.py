import csv
import hashlib
import io
import json
import secrets
from datetime import date
from decimal import Decimal, InvalidOperation
from urllib.parse import quote

from django.contrib.auth.hashers import check_password, make_password
from django.core import signing
from django.db import IntegrityError, transaction
from django.http import HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import ActivityLog, Branch, Category, Equipment, Expense, InventoryItem, McpToken, User, WorkerPayment

SESSION_MAX_AGE = 60 * 60 * 12


def json_body(request):
    try:
        return json.loads(request.body or b'{}')
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


def error(message, status=400):
    return JsonResponse({'error': str(message)}, status=status)


def safe_user(user):
    return {
        'id': user.id,
        'uid': user.uid,
        'email': user.email,
        'displayName': user.display_name or user.email.split('@')[0],
        'role': user.role,
        'assignedBranchId': user.assigned_branch_id,
        'isActive': user.is_active,
        'createdByEmail': user.created_by_email,
        'createdAt': user.created_at.isoformat(),
    }


def create_session(user):
    signed = signing.dumps({'uid': user.uid}, salt='branchledger.session')
    return f'bl_sess_{signed}'


def require_actor(request, admin=False):
    header = request.headers.get('Authorization', '')
    if not header.startswith('Bearer '):
        return None, error('Authentication required.', 401)
    token = header[7:].strip()
    if not token.startswith('bl_sess_'):
        return None, error('Invalid session.', 401)
    try:
        payload = signing.loads(token[len('bl_sess_'):], salt='branchledger.session', max_age=SESSION_MAX_AGE)
        user = User.objects.get(uid=payload['uid'], is_active=True)
    except (signing.BadSignature, signing.SignatureExpired, KeyError, User.DoesNotExist):
        return None, error('Session expired. Please sign in again.', 401)
    if admin and user.role != 'admin':
        return None, error('Administrator access required.', 403)
    request.api_user = user
    return user, None


def log_action(user, entity, action, summary, branch=None):
    ActivityLog.objects.create(
        owner_uid=user.uid,
        branch=branch,
        entity_type=entity,
        action=action,
        summary=summary[:500],
        actor_email=user.email,
    )


def serialize_branch(row):
    return {'id': row.id, 'name': row.name, 'type': row.type, 'location': row.location,
            'managerName': row.manager_name, 'isActive': row.is_active, 'createdAt': row.created_at.isoformat()}


def serialize_category(row):
    return {'id': row.id, 'name': row.name, 'scope': row.scope,
            'createdByEmail': row.created_by_email, 'createdAt': row.created_at.isoformat()}


def serialize_inventory(row):
    return {'id': row.id, 'branchId': row.branch_id, 'sku': row.sku, 'name': row.name,
            'category': row.category, 'quantity': row.quantity, 'unit': row.unit,
            'reorderLevel': row.reorder_level, 'unitCost': float(row.unit_cost),
            'updatedAt': row.updated_at.isoformat()}


def serialize_expense(row):
    return {'id': row.id, 'branchId': row.branch_id, 'expenseDate': row.expense_date.isoformat(),
            'category': row.category, 'description': row.description, 'amount': float(row.amount),
            'paymentMethod': row.payment_method, 'referenceNo': row.reference_no,
            'createdByEmail': row.created_by_email, 'createdAt': row.created_at.isoformat()}


def serialize_payment(row):
    return {'id': row.id, 'branchId': row.branch_id, 'workerName': row.worker_name,
            'workerRole': row.worker_role, 'paymentDate': row.payment_date.isoformat(),
            'periodLabel': row.period_label, 'amount': float(row.amount),
            'paymentMethod': row.payment_method, 'status': row.status, 'notes': row.notes,
            'createdAt': row.created_at.isoformat()}


def serialize_equipment(row):
    return {'id': row.id, 'branchId': row.branch_id, 'assetCode': row.asset_code,
            'name': row.name, 'category': row.category, 'status': row.status,
            'assignedTo': row.assigned_to, 'lastCheckedDate': row.last_checked_date.isoformat(),
            'notes': row.notes, 'updatedAt': row.updated_at.isoformat()}


def serialize_log(row):
    return {'id': row.id, 'branchId': row.branch_id, 'entityType': row.entity_type,
            'action': row.action, 'summary': row.summary, 'actorEmail': row.actor_email,
            'createdAt': row.created_at.isoformat()}


def _auth_status_response():
    admin = User.objects.filter(role='admin', is_active=True).order_by('id').first()
    return JsonResponse({
        'adminInitialized': admin is not None,
        'designatedAdminEmail': os_admin_email() or (admin.email if admin else ''),
        'googleAuthEnabled': False,
    })


def os_admin_email():
    import os
    return os.environ.get('ADMIN_EMAIL', '').strip().lower()


@csrf_exempt
@require_http_methods(['GET'])
def health(_request):
    return JsonResponse({'ok': True})


@csrf_exempt
@require_http_methods(['GET'])
def auth_status(request):
    return _auth_status_response()


@csrf_exempt
@require_http_methods(['GET'])
def auth_config(_request):
    return JsonResponse({'enabled': False, 'config': None})


@csrf_exempt
@require_http_methods(['POST'])
def bootstrap_admin(request):
    body = json_body(request)
    if body is None:
        return error('Invalid JSON body.')
    email = str(body.get('email', '')).strip().lower()
    password = str(body.get('password', ''))
    display_name = str(body.get('displayName', '')).strip() or 'Administrator'
    designated_email = os_admin_email()
    if not designated_email:
        return error('Admin setup is not available until the server administrator configures ADMIN_EMAIL.', 503)
    if email != designated_email:
        return error('Use the administrator email configured for this server.', 403)
    if '@' not in email:
        return error('Please enter a valid admin email address.')
    if len(password) < 8:
        return error('Admin password must be at least 8 characters long.')
    try:
        with transaction.atomic():
            if User.objects.filter(role='admin').exists():
                return error('Admin account has already been initialized.')
            user = User.objects.create(
                uid=f'admin:{secrets.token_urlsafe(18)}', email=email,
                display_name=display_name, role='admin', password_hash=make_password(password),
                is_active=True, created_by_email=email,
            )
            log_action(user, 'admin', 'initialized', f'Initialized admin account ({email})')
        return JsonResponse({'token': create_session(user), 'user': safe_user(user)}, status=201)
    except IntegrityError:
        return error('An account with that email already exists.')


@csrf_exempt
@require_http_methods(['POST'])
def password_login(request):
    body = json_body(request)
    if body is None:
        return error('Invalid JSON body.')
    email = str(body.get('email', '')).strip().lower()
    password = str(body.get('password', ''))
    user = User.objects.filter(email=email, is_active=True).first()
    if not user or not check_password(password, user.password_hash):
        return error('Invalid email or password.', 401)
    return JsonResponse({'token': create_session(user), 'user': safe_user(user)})


@csrf_exempt
@require_http_methods(['GET'])
def auth_me(request):
    user, failure = require_actor(request)
    return failure or JsonResponse({'user': safe_user(user)})


@csrf_exempt
@require_http_methods(['GET'])
def workspace(request):
    user, failure = require_actor(request)
    if failure:
        return failure
    branches = Branch.objects.all()
    branch_ids = list(branches.values_list('id', flat=True))
    categories = Category.objects.all()
    inventory = InventoryItem.objects.filter(branch_id__in=branch_ids)
    expenses = Expense.objects.filter(branch_id__in=branch_ids)
    payments = WorkerPayment.objects.filter(branch_id__in=branch_ids)
    equipment = Equipment.objects.filter(branch_id__in=branch_ids)
    logs = ActivityLog.objects.filter(branch_id__in=branch_ids) | ActivityLog.objects.filter(branch__isnull=True)
    return JsonResponse({
        'user': safe_user(user),
        'branches': [serialize_branch(row) for row in branches],
        'categories': [serialize_category(row) for row in categories],
        'inventory': [serialize_inventory(row) for row in inventory],
        'expenses': [serialize_expense(row) for row in expenses],
        'workerPayments': [serialize_payment(row) for row in payments],
        'equipment': [serialize_equipment(row) for row in equipment],
        'activityLogs': [serialize_log(row) for row in logs.distinct()[:80]],
        'report': None,
    })


@csrf_exempt
@require_http_methods(['POST'])
def export_report(request):
    user, failure = require_actor(request)
    if failure:
        return failure
    body = json_body(request) or {}
    branch_id = body.get('branchId')
    branches = Branch.objects.all()
    expenses = Expense.objects.all()
    payments = WorkerPayment.objects.all()
    if branch_id:
        branches, expenses, payments = branches.filter(id=branch_id), expenses.filter(branch_id=branch_id), payments.filter(branch_id=branch_id)
    branch_names = {row.id: row.name for row in branches}
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['Record Type', 'Date', 'Branch', 'Category / Role', 'Description / Worker', 'Payment Method', 'Status', 'Amount (PHP)', 'Reference / Notes'])
    for row in expenses:
        writer.writerow(['Expense', row.expense_date.isoformat(), branch_names.get(row.branch_id, f'Branch #{row.branch_id}'), row.category, row.description, row.payment_method, 'Recorded', f'{row.amount:.2f}', row.reference_no])
    for row in payments:
        writer.writerow(['Worker Payment', row.payment_date.isoformat(), branch_names.get(row.branch_id, f'Branch #{row.branch_id}'), row.worker_role, row.worker_name, row.payment_method, row.status, f'{row.amount:.2f}', row.notes])
    return JsonResponse({'csv': output.getvalue()})


def branch_access(user, branch_id):
    branch = Branch.objects.filter(id=branch_id).first()
    if not branch:
        raise ValueError('Branch not found.')
    return branch


@csrf_exempt
@require_http_methods(['POST', 'DELETE'])
def branches(request, item_id=None):
    user, failure = require_actor(request, admin=request.method == 'POST' or request.method == 'DELETE')
    if failure:
        return failure
    try:
        if request.method == 'POST':
            body = json_body(request) or {}
            name, kind, location = str(body.get('name', '')).strip(), body.get('type'), str(body.get('location', '')).strip()
            if not name or kind not in {'warehouse', 'retail_store', 'project_site'} or not location:
                return error('Enter a branch name, type, and location.')
            row = Branch.objects.create(owner_uid=user.uid, name=name, type=kind, location=location,
                                        manager_name=str(body.get('managerName', '')).strip())
            log_action(user, 'branch', 'created', f'Added branch "{row.name}"', row)
            return JsonResponse(serialize_branch(row), status=201)
        row = Branch.objects.get(id=item_id)
        label = row.name
        row.delete()
        log_action(user, 'branch', 'deleted', f'Admin removed branch "{label}"')
        return JsonResponse({'deleted': True})
    except Branch.DoesNotExist:
        return error('Branch not found.')
    except ValueError as exc:
        return error(exc)


@csrf_exempt
@require_http_methods(['POST', 'DELETE'])
def categories(request, item_id=None):
    user, failure = require_actor(request, admin=True)
    if failure:
        return failure
    if request.method == 'POST':
        body = json_body(request) or {}
        name, scope = str(body.get('name', '')).strip(), body.get('scope')
        if not name or scope not in {'expense', 'inventory', 'equipment'}:
            return error('Enter a category name and valid scope.')
        try:
            row = Category.objects.create(name=name, scope=scope, created_by_email=user.email)
        except IntegrityError:
            return error('That category already exists under this scope.')
        log_action(user, 'category', 'created', f'Added {scope} category "{name}"')
        return JsonResponse(serialize_category(row), status=201)
    row = Category.objects.filter(id=item_id).first()
    if not row:
        return error('Category not found.')
    label = f'{row.scope} category "{row.name}"'
    row.delete()
    log_action(user, 'category', 'deleted', f'Removed {label}')
    return JsonResponse({'deleted': True})


@csrf_exempt
@require_http_methods(['POST', 'PATCH', 'DELETE'])
def expenses(request, item_id=None):
    user, failure = require_actor(request)
    if failure:
        return failure
    if request.method == 'POST':
        body = json_body(request) or {}
        try:
            branch = branch_access(user, int(body.get('branchId')))
            amount = Decimal(str(body.get('amount')))
            expense_date = date.fromisoformat(str(body.get('expenseDate', '')))
        except (ValueError, InvalidOperation):
            return error('Enter a valid branch, date, and amount.')
        payment = body.get('paymentMethod')
        description, category = str(body.get('description', '')).strip(), str(body.get('category', '')).strip()
        if amount <= 0 or payment not in {'cash', 'gcash', 'bank'} or not description or not category:
            return error('Enter a category, description, positive amount, and valid payment method.')
        row = Expense.objects.create(owner_uid=user.uid, branch=branch, expense_date=expense_date,
                                     category=category, description=description, amount=amount,
                                     payment_method=payment, reference_no=str(body.get('referenceNo', '')).strip(),
                                     created_by_email=user.email)
        log_action(user, 'expense', 'created', f'Logged {amount} {payment.upper()} at {branch.name}: {description}', branch)
        return JsonResponse(serialize_expense(row), status=201)
    row = Expense.objects.select_related('branch').filter(id=item_id).first()
    if not row:
        return error('Expense record not found.')
    if request.method == 'PATCH':
        body = json_body(request) or {}
        try:
            expense_date = date.fromisoformat(str(body.get('expenseDate', row.expense_date.isoformat())))
            amount = Decimal(str(body.get('amount', row.amount)))
        except (ValueError, InvalidOperation):
            return error('Enter a valid expense date and amount.')
        payment = body.get('paymentMethod', row.payment_method)
        category = str(body.get('category', row.category)).strip()
        description = str(body.get('description', row.description)).strip()
        if amount <= 0 or payment not in {'cash', 'gcash', 'bank'} or not category or not description:
            return error('Enter a category, description, positive amount, and valid payment method.')
        row.expense_date = expense_date
        row.category = category
        row.description = description
        row.amount = amount
        row.payment_method = payment
        row.reference_no = str(body.get('referenceNo', row.reference_no)).strip()
        row.save(update_fields=['expense_date', 'category', 'description', 'amount', 'payment_method', 'reference_no'])
        log_action(user, 'expense', 'updated', f'Updated expense entry: {row.description}', row.branch)
        return JsonResponse(serialize_expense(row))
    if user.role != 'admin' and (row.owner_uid != user.uid or row.branch_id != user.assigned_branch_id):
        return error('Forbidden: Only an administrator or the creator can remove this entry.', 403)
    log_action(user, 'expense', 'deleted', f'Removed expense entry: {row.description}', row.branch)
    row.delete()
    return JsonResponse({'deleted': True})


@csrf_exempt
@require_http_methods(['POST', 'PATCH', 'DELETE'])
def inventory(request, item_id=None):
    user, failure = require_actor(request, admin=request.method in {'POST', 'DELETE'})
    if failure:
        return failure
    if request.method == 'POST':
        body = json_body(request) or {}
        try:
            branch = Branch.objects.get(id=int(body.get('branchId')))
            quantity = int(body.get('quantity', 0)); reorder = int(body.get('reorderLevel', 5)); cost = Decimal(str(body.get('unitCost', 0)))
        except (Branch.DoesNotExist, ValueError, InvalidOperation):
            return error('Enter valid inventory values and branch.')
        sku, name = str(body.get('sku', '')).strip().upper(), str(body.get('name', '')).strip()
        if not sku or not name or quantity < 0 or reorder < 0 or cost < 0:
            return error('SKU/name are required and quantities/cost cannot be negative.')
        try:
            row = InventoryItem.objects.create(owner_uid=user.uid, branch=branch, sku=sku, name=name,
                category=str(body.get('category', '')).strip(), quantity=quantity,
                unit=str(body.get('unit', 'pcs')).strip() or 'pcs', reorder_level=reorder, unit_cost=cost)
        except IntegrityError:
            return error('That SKU already exists at this branch.')
        log_action(user, 'inventory', 'created', f'Added SKU {sku} ({name})', branch)
        return JsonResponse(serialize_inventory(row), status=201)
    row = InventoryItem.objects.select_related('branch').filter(id=item_id).first()
    if not row:
        return error('Inventory item not found.')
    if request.method == 'DELETE':
        log_action(user, 'inventory', 'deleted', f'Removed {row.sku} ({row.name})', row.branch)
        row.delete()
        return JsonResponse({'deleted': True})
    body = json_body(request) or {}
    try:
        quantity = int(body.get('quantity'))
    except (ValueError, TypeError):
        return error('Invalid inventory adjustment.')
    if quantity < 0:
        return error('Inventory quantity cannot be negative.')
    sku = str(body.get('sku', row.sku)).strip().upper()
    name = str(body.get('name', row.name)).strip()
    category = str(body.get('category', row.category)).strip()
    unit = str(body.get('unit', row.unit)).strip() or 'pcs'
    try:
        reorder = int(body.get('reorderLevel', row.reorder_level))
        cost = Decimal(str(body.get('unitCost', row.unit_cost)))
    except (ValueError, TypeError, InvalidOperation):
        return error('Enter valid reorder level and unit cost.')
    if not sku or not name or reorder < 0 or cost < 0:
        return error('SKU/name are required and reorder level/unit cost cannot be negative.')
    if InventoryItem.objects.filter(branch_id=row.branch_id, sku=sku).exclude(id=row.id).exists():
        return error('That SKU already exists at this branch.')
    row.sku, row.name, row.category = sku, name, category
    row.quantity, row.unit = quantity, unit
    row.reorder_level, row.unit_cost = reorder, cost
    row.save()
    log_action(user, 'inventory', 'updated', f'Updated SKU {row.sku} ({row.name}); quantity {quantity}', row.branch)
    return JsonResponse(serialize_inventory(row))


@csrf_exempt
@require_http_methods(['POST', 'PATCH'])
def worker_payments(request, item_id=None):
    user, failure = require_actor(request)
    if failure:
        return failure
    body = json_body(request) or {}
    if request.method == 'POST':
        try:
            branch = branch_access(user, int(body.get('branchId')))
            payment_date = date.fromisoformat(str(body.get('paymentDate', '')))
            amount = Decimal(str(body.get('amount')))
        except (ValueError, InvalidOperation):
            return error('Enter a valid branch, payment date, and amount.')
        payment_method, status = body.get('paymentMethod'), body.get('status', 'paid')
        if amount <= 0 or payment_method not in {'cash', 'gcash', 'bank'} or status not in {'paid', 'pending'}:
            return error('Enter a positive amount and valid payment method/status.')
        row = WorkerPayment.objects.create(owner_uid=user.uid, branch=branch,
            worker_name=str(body.get('workerName', '')).strip(), worker_role=str(body.get('workerRole', '')).strip(),
            payment_date=payment_date, period_label=str(body.get('periodLabel', 'Daily Shift')).strip(),
            amount=amount, payment_method=payment_method, status=status, notes=str(body.get('notes', '')))
        log_action(user, 'worker_payment', 'created', f'Recorded payment for {row.worker_name}', branch)
        return JsonResponse(serialize_payment(row), status=201)
    row = WorkerPayment.objects.select_related('branch').filter(id=item_id).first()
    if not row:
        return error('Worker payment not found.')
    status = body.get('status')
    if status not in {'paid', 'pending'}:
        return error('Invalid payment status update.')
    row.status = status
    row.save(update_fields=['status'])
    log_action(user, 'worker_payment', 'updated', f'Updated {row.worker_name} payment status to {status}', row.branch)
    return JsonResponse(serialize_payment(row))


@csrf_exempt
@require_http_methods(['POST', 'PATCH'])
def equipment(request, item_id=None):
    user, failure = require_actor(request, admin=request.method == 'POST')
    if failure:
        return failure
    body = json_body(request) or {}
    statuses = {'operational', 'deployed', 'maintenance', 'out_of_service'}
    if request.method == 'POST':
        try:
            branch = Branch.objects.get(id=int(body.get('branchId')))
            last_checked = date.fromisoformat(str(body.get('lastCheckedDate', '')))
        except (Branch.DoesNotExist, ValueError):
            return error('Enter a valid branch and last-checked date.')
        if body.get('status') not in statuses:
            return error('Invalid equipment status.')
        row = Equipment.objects.create(owner_uid=user.uid, branch=branch,
            asset_code=str(body.get('assetCode', '')).strip(), name=str(body.get('name', '')).strip(),
            category=str(body.get('category', '')).strip(), status=body['status'],
            assigned_to=str(body.get('assignedTo', '')).strip(), last_checked_date=last_checked,
            notes=str(body.get('notes', '')))
        log_action(user, 'equipment', 'created', f'Registered {row.asset_code} ({row.name})', branch)
        return JsonResponse(serialize_equipment(row), status=201)
    row = Equipment.objects.select_related('branch').filter(id=item_id).first()
    if not row:
        return error('Equipment not found.')
    if body.get('status') not in statuses:
        return error('Invalid equipment status update.')
    row.status = body['status']
    for key, field in [('assignedTo', 'assigned_to'), ('notes', 'notes')]:
        if key in body:
            setattr(row, field, str(body[key]))
    if body.get('lastCheckedDate'):
        try:
            row.last_checked_date = date.fromisoformat(body['lastCheckedDate'])
        except ValueError:
            return error('Invalid last-checked date.')
    row.save()
    log_action(user, 'equipment', 'updated', f'Updated {row.asset_code} status to {row.status}', row.branch)
    return JsonResponse(serialize_equipment(row))


@csrf_exempt
@require_http_methods(['GET', 'POST'])
def admin_users(request, user_id=None):
    user, failure = require_actor(request, admin=True)
    if failure:
        return failure
    if request.method == 'GET':
        return JsonResponse({'users': [safe_user(row) for row in User.objects.all()]})
    body = json_body(request) or {}
    email = str(body.get('email', '')).strip().lower()
    password = str(body.get('password', ''))
    display_name = str(body.get('displayName', '')).strip()
    if '@' not in email or len(password) < 8 or len(display_name) < 2:
        return error('Enter a valid email, a display name, and a password of at least 8 characters.')
    assigned_id = body.get('assignedBranchId')
    branch = Branch.objects.filter(id=assigned_id).first() if assigned_id else None
    try:
        created = User.objects.create(uid=f'user:{secrets.token_urlsafe(18)}', email=email,
            display_name=display_name, role='admin' if body.get('role') == 'admin' else 'staff',
            password_hash=make_password(password), assigned_branch=branch,
            created_by_email=user.email)
    except IntegrityError:
        return error('An account with that email already exists.')
    log_action(user, 'user', 'created', f'Created account for {email}')
    return JsonResponse({'user': safe_user(created)}, status=201)


@csrf_exempt
@require_http_methods(['PATCH', 'DELETE'])
def admin_user_detail(request, user_id):
    actor, failure = require_actor(request, admin=True)
    if failure:
        return failure
    user = User.objects.filter(id=user_id).first()
    if not user:
        return error('User not found.')
    if request.method == 'DELETE':
        if user.id == actor.id:
            return error('You cannot delete the account currently signed in.')
        email = user.email
        user.delete()
        log_action(actor, 'user', 'deleted', f'Deleted account for {email}')
        return JsonResponse({'deleted': True})
    body = json_body(request) or {}
    if 'role' in body and body['role'] in {'admin', 'staff'}:
        user.role = body['role']
    if isinstance(body.get('isActive'), bool):
        user.is_active = body['isActive']
    if 'assignedBranchId' in body:
        user.assigned_branch = Branch.objects.filter(id=body['assignedBranchId']).first() if body['assignedBranchId'] else None
    if body.get('password'):
        if len(body['password']) < 8:
            return error('Password must be at least 8 characters.')
        user.password_hash = make_password(str(body['password']))
    user.save()
    log_action(actor, 'user', 'updated', f'Updated account for {user.email}')
    return JsonResponse({'user': safe_user(user)})


@csrf_exempt
@require_http_methods(['GET', 'POST'])
def mcp_tokens(request, token_id=None):
    user, failure = require_actor(request, admin=True)
    if failure:
        return failure
    if request.method == 'GET':
        rows = McpToken.objects.all()
        return JsonResponse({'tokens': [{
            'id': row.id, 'label': row.label, 'tokenPrefix': row.token_prefix,
            'permissions': row.permissions, 'createdByEmail': row.created_by_email,
            'isRevoked': row.is_revoked,
            'lastUsedAt': row.last_used_at.isoformat() if row.last_used_at else None,
            'createdAt': row.created_at.isoformat(),
        } for row in rows]})
    body = json_body(request) or {}
    label = str(body.get('label', '')).strip()
    if not label:
        return error('Token label is required.')
    raw = f"bl_mcp_{secrets.token_hex(24)}"
    row = McpToken.objects.create(label=label, token_prefix=f'{raw[:14]}...',
        token_hash=hashlib.sha256(raw.encode()).hexdigest(),
        permissions='read_write' if body.get('permissions') == 'read_write' else 'read',
        created_by_email=user.email)
    log_action(user, 'mcp_token', 'created', f'Created MCP token "{label}"')
    return JsonResponse({'token': {
        'id': row.id, 'label': row.label, 'tokenPrefix': row.token_prefix,
        'permissions': row.permissions, 'createdByEmail': row.created_by_email,
        'isRevoked': row.is_revoked, 'lastUsedAt': None, 'createdAt': row.created_at.isoformat(),
    }, 'rawToken': raw}, status=201)


@csrf_exempt
@require_http_methods(['DELETE'])
def mcp_token_detail(request, token_id):
    user, failure = require_actor(request, admin=True)
    if failure:
        return failure
    row = McpToken.objects.filter(id=token_id).first()
    if not row:
        return error('MCP token not found.')
    row.is_revoked = True
    row.save(update_fields=['is_revoked'])
    log_action(user, 'mcp_token', 'revoked', f'Revoked MCP token "{row.label}"')
    return JsonResponse({'revoked': True})


def sheets_request(method, url, access_token, payload=None):
    import requests

    response = requests.request(method, url, headers={
        'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json',
    }, json=payload, timeout=30)
    try:
        data = response.json()
    except ValueError:
        data = {}
    if not response.ok:
        raise ValueError(data.get('error', {}).get('message') or f'Google Sheets request failed ({response.status_code}).')
    return data


def sheet_values_payload(sheets):
    return {'valueInputOption': 'USER_ENTERED', 'data': [
        {'range': f"'{sheet['name'].replace(chr(39), chr(39) * 2)}'!A1", 'majorDimension': 'ROWS', 'values': sheet.get('rows', [])}
        for sheet in sheets
    ]}


@csrf_exempt
@require_http_methods(['POST'])
def sheets_api(request, action):
    _user, failure = require_actor(request)
    if failure:
        return failure
    token = request.headers.get('X-Google-Access-Token', '').strip()
    if not token:
        return error('Missing Google Sheets access token.')
    body = json_body(request) or {}
    try:
        base = 'https://sheets.googleapis.com/v4/spreadsheets'
        if action == 'create':
            title, sheets = str(body.get('title', '')).strip(), body.get('sheets', [])
            if not title or not sheets:
                return error('Spreadsheet title and sheets are required.')
            created = sheets_request('POST', base, token, {
                'properties': {'title': title},
                'sheets': [{'properties': {'title': item['name'], 'gridProperties': {'frozenRowCount': 1}}} for item in sheets],
            })
            sheet_id = created['spreadsheetId']
            sheets_request('POST', f'{base}/{quote(sheet_id, safe="")}/values:batchUpdate', token, sheet_values_payload(sheets))
            return JsonResponse({'spreadsheetId': sheet_id,
                'spreadsheetUrl': created.get('spreadsheetUrl', f'https://docs.google.com/spreadsheets/d/{sheet_id}/edit'),
                'title': title}, status=201)
        if action == 'inspect':
            sheet_id = str(body.get('spreadsheetId', '')).strip()
            if len(sheet_id) < 15:
                return error('Invalid Google Spreadsheet ID.')
            info = sheets_request('GET', f'{base}/{quote(sheet_id, safe="")}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)', token)
            titles = [item['properties']['title'] for item in info.get('sheets', [])]
            ids = {item['properties']['title']: item['properties']['sheetId'] for item in info.get('sheets', [])}
            return JsonResponse({'spreadsheetId': sheet_id, 'title': info.get('properties', {}).get('title', 'Untitled Spreadsheet'),
                'spreadsheetUrl': info.get('spreadsheetUrl', f'https://docs.google.com/spreadsheets/d/{sheet_id}/edit'),
                'sheetTitles': titles, 'sheetIds': ids})
        if action == 'sync':
            existing, sheets = body.get('existing') or {}, body.get('sheets') or []
            sheet_id = str(existing.get('spreadsheetId', '')).strip()
            if not sheet_id or not sheets:
                return error('Target spreadsheet info and sheets are required.')
            sheet_id = quote(sheet_id, safe='')
            current = sheets_request('GET', f'{base}/{sheet_id}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)', token)
            existing_sheets = {item['properties']['title'] for item in current.get('sheets', [])}
            missing = [item for item in sheets if item['name'] not in existing_sheets]
            if missing:
                sheets_request('POST', f'{base}/{sheet_id}:batchUpdate', token, {'requests': [
                    {'addSheet': {'properties': {'title': item['name'], 'gridProperties': {'frozenRowCount': 1}}}}
                    for item in missing
                ]})
            sheets_request('POST', f'{base}/{sheet_id}/values:batchClear', token, {'ranges': [f"'{item['name'].replace(chr(39), chr(39) * 2)}'!A:Z" for item in sheets]})
            sheets_request('POST', f'{base}/{sheet_id}/values:batchUpdate', token, sheet_values_payload(sheets))
            title = existing.get('title') or current.get('properties', {}).get('title', 'Spreadsheet')
            url = existing.get('spreadsheetUrl') or current.get('spreadsheetUrl', f'https://docs.google.com/spreadsheets/d/{sheet_id}/edit')
            return JsonResponse({'spreadsheetId': existing['spreadsheetId'], 'spreadsheetUrl': url, 'title': title})
        return error('Unknown Sheets action.', 404)
    except Exception as exc:
        return error(exc)


@csrf_exempt
@require_http_methods(['POST'])
def mcp(request):
    header = request.headers.get('Authorization', '')
    raw = header[7:].strip() if header.startswith('Bearer ') else ''
    digest = hashlib.sha256(raw.encode()).hexdigest() if raw else ''
    token = McpToken.objects.filter(token_hash=digest, is_revoked=False).first()
    body = json_body(request) or {}
    rpc_id, method = body.get('id'), body.get('method', '')
    if not token:
        return JsonResponse({'jsonrpc': '2.0', 'id': rpc_id, 'error': {'code': -32001, 'message': 'Unauthorized: Invalid or revoked MCP token.'}}, status=401)
    token.last_used_at = timezone.now(); token.save(update_fields=['last_used_at'])
    if method == 'notifications/initialized':
        return JsonResponse({}, status=204)
    if method == 'ping':
        return JsonResponse({'jsonrpc': '2.0', 'id': rpc_id, 'result': {}})
    if method == 'initialize':
        return JsonResponse({'jsonrpc': '2.0', 'id': rpc_id, 'result': {
            'protocolVersion': '2024-11-05', 'serverInfo': {'name': 'branchledger-mcp', 'version': '1.0.0'},
            'capabilities': {'tools': {}, 'resources': {}},
        }})
    if method in {'tools/list', 'resources/list'}:
        return JsonResponse({'jsonrpc': '2.0', 'id': rpc_id, 'result': {'tools': [], 'resources': []}})
    return JsonResponse({'jsonrpc': '2.0', 'id': rpc_id, 'error': {'code': -32601, 'message': 'This MCP method is not implemented by the Django backend.'}}, status=501)
