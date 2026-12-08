from django.urls import path

from . import views

urlpatterns = [
    path('api/health', views.health),
    path('api/auth/status', views.auth_status),
    path('api/auth/config', views.auth_config),
    path('api/auth/bootstrap-admin', views.bootstrap_admin),
    path('api/auth/login', views.password_login),
    path('api/auth/me', views.auth_me),
    path('api/workspace', views.workspace),
    path('api/reports/export', views.export_report),
    path('api/branches', views.branches),
    path('api/branches/<int:item_id>', views.branches),
    path('api/categories', views.categories),
    path('api/categories/<int:item_id>', views.categories),
    path('api/expenses', views.expenses),
    path('api/expenses/<int:item_id>', views.expenses),
    path('api/inventory', views.inventory),
    path('api/inventory/<int:item_id>', views.inventory),
    path('api/worker-payments', views.worker_payments),
    path('api/worker-payments/<int:item_id>', views.worker_payments),
    path('api/equipment', views.equipment),
    path('api/equipment/<int:item_id>', views.equipment),
    path('api/admin/users', views.admin_users),
    path('api/admin/users/<int:user_id>', views.admin_user_detail),
    path('api/admin/mcp-tokens', views.mcp_tokens),
    path('api/admin/mcp-tokens/<int:token_id>', views.mcp_token_detail),
    path('api/sheets/create', views.sheets_api, {'action': 'create'}),
    path('api/sheets/inspect', views.sheets_api, {'action': 'inspect'}),
    path('api/sheets/sync', views.sheets_api, {'action': 'sync'}),
    path('mcp', views.mcp),
]
