from django.urls import include, path

urlpatterns = [path('', include('ledger_api.urls'))]
