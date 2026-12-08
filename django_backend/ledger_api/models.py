from django.db import models


class User(models.Model):
    uid = models.CharField(max_length=80, unique=True)
    email = models.EmailField(unique=True)
    display_name = models.CharField(max_length=160, blank=True)
    role = models.CharField(max_length=12, choices=[('admin', 'Admin'), ('staff', 'Staff')], default='staff')
    password_hash = models.CharField(max_length=255)
    assigned_branch = models.ForeignKey('Branch', null=True, blank=True, on_delete=models.SET_NULL, related_name='assigned_users')
    is_active = models.BooleanField(default=True)
    created_by_email = models.EmailField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']


class Branch(models.Model):
    owner_uid = models.CharField(max_length=80)
    name = models.CharField(max_length=160)
    type = models.CharField(max_length=30)
    location = models.CharField(max_length=255)
    manager_name = models.CharField(max_length=160, blank=True, default='')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Category(models.Model):
    name = models.CharField(max_length=100)
    scope = models.CharField(max_length=20)
    created_by_email = models.EmailField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['scope', 'name']
        constraints = [models.UniqueConstraint(fields=['scope', 'name'], name='unique_category_per_scope')]


class InventoryItem(models.Model):
    owner_uid = models.CharField(max_length=80)
    branch = models.ForeignKey(Branch, on_delete=models.CASCADE, related_name='inventory')
    sku = models.CharField(max_length=80)
    name = models.CharField(max_length=180)
    category = models.CharField(max_length=100)
    quantity = models.IntegerField(default=0)
    unit = models.CharField(max_length=40, default='pcs')
    reorder_level = models.IntegerField(default=5)
    unit_cost = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']
        constraints = [models.UniqueConstraint(fields=['branch', 'sku'], name='unique_sku_per_branch')]


class Expense(models.Model):
    owner_uid = models.CharField(max_length=80)
    branch = models.ForeignKey(Branch, on_delete=models.CASCADE, related_name='expenses')
    expense_date = models.DateField()
    category = models.CharField(max_length=100)
    description = models.CharField(max_length=500)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    payment_method = models.CharField(max_length=12)
    reference_no = models.CharField(max_length=160, blank=True, default='')
    created_by_email = models.EmailField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-expense_date', '-id']


class WorkerPayment(models.Model):
    owner_uid = models.CharField(max_length=80)
    branch = models.ForeignKey(Branch, on_delete=models.CASCADE, related_name='worker_payments')
    worker_name = models.CharField(max_length=180)
    worker_role = models.CharField(max_length=120)
    payment_date = models.DateField()
    period_label = models.CharField(max_length=100, default='Daily Shift')
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    payment_method = models.CharField(max_length=12)
    status = models.CharField(max_length=12, default='paid')
    notes = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-payment_date', '-id']


class Equipment(models.Model):
    owner_uid = models.CharField(max_length=80)
    branch = models.ForeignKey(Branch, on_delete=models.CASCADE, related_name='equipment')
    asset_code = models.CharField(max_length=80)
    name = models.CharField(max_length=180)
    category = models.CharField(max_length=100)
    status = models.CharField(max_length=24, default='operational')
    assigned_to = models.CharField(max_length=180, blank=True, default='')
    last_checked_date = models.DateField()
    notes = models.TextField(blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']


class ActivityLog(models.Model):
    owner_uid = models.CharField(max_length=80)
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.SET_NULL, related_name='activity_logs')
    entity_type = models.CharField(max_length=40)
    action = models.CharField(max_length=40)
    summary = models.CharField(max_length=500)
    actor_email = models.EmailField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']


class McpToken(models.Model):
    label = models.CharField(max_length=100)
    token_prefix = models.CharField(max_length=24)
    token_hash = models.CharField(max_length=64, unique=True)
    permissions = models.CharField(max_length=16, default='read')
    created_by_email = models.EmailField()
    is_revoked = models.BooleanField(default=False)
    last_used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
