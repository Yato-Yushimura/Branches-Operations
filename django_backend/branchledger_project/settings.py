import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DEBUG = os.environ.get('DJANGO_DEBUG', '').lower() == 'true'
SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY')
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = 'local-debug-key-do-not-use-in-production'
    else:
        raise RuntimeError('Set DJANGO_SECRET_KEY before starting Django with DEBUG disabled.')

def split_env(name, default=''):
    return [item.strip() for item in os.environ.get(name, default).split(',') if item.strip()]

ALLOWED_HOSTS = split_env('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1')

INSTALLED_APPS = [
    'django.contrib.contenttypes',
    'django.contrib.auth',
    'django.contrib.sessions',
    'ledger_api',
]

MIDDLEWARE = [
    'ledger_api.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
]

ROOT_URLCONF = 'branchledger_project.urls'
TEMPLATES = []
WSGI_APPLICATION = 'branchledger_project.wsgi.application'

DATABASE_ENGINE = os.environ.get('DJANGO_DATABASE_ENGINE', 'django.db.backends.mysql')
if DATABASE_ENGINE == 'django.db.backends.mysql':
    try:
        import pymysql
        pymysql.install_as_MySQLdb()
    except ImportError as exc:
        raise RuntimeError('Install the backend requirements before using MySQL.') from exc
    mysql_options = {'charset': 'utf8mb4'}
    if os.environ.get('MYSQL_SSL_CA'):
        mysql_options['ssl'] = {'ca': os.environ['MYSQL_SSL_CA']}
    DATABASES = {'default': {
        'ENGINE': DATABASE_ENGINE,
        'NAME': os.environ.get('MYSQL_DATABASE') or os.environ.get('MYSQLDATABASE', 'branchledger'),
        'USER': os.environ.get('MYSQL_USER') or os.environ.get('MYSQLUSER', 'root'),
        'PASSWORD': os.environ.get('MYSQL_PASSWORD') or os.environ.get('MYSQLPASSWORD', ''),
        'HOST': os.environ.get('MYSQL_HOST') or os.environ.get('MYSQLHOST', '127.0.0.1'),
        'PORT': os.environ.get('MYSQL_PORT') or os.environ.get('MYSQLPORT', '3306'),
        'OPTIONS': mysql_options,
        'CONN_MAX_AGE': 60,
    }}
elif DATABASE_ENGINE == 'django.db.backends.sqlite3':
    DATABASES = {'default': {'ENGINE': DATABASE_ENGINE, 'NAME': os.environ.get('SQLITE_PATH', BASE_DIR / 'local.sqlite3')}}
else:
    raise RuntimeError('DJANGO_DATABASE_ENGINE must be MySQL or SQLite for local checks.')

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
USE_TZ = True
TIME_ZONE = 'Asia/Manila'
LANGUAGE_CODE = 'en-us'
APPEND_SLASH = False

CORS_ALLOWED_ORIGINS = split_env(
    'CORS_ALLOWED_ORIGINS',
    'https://yato-yushimura.github.io',
)
CORS_ALLOW_HEADERS = 'authorization,content-type,x-google-access-token'
CSRF_TRUSTED_ORIGINS = split_env('CSRF_TRUSTED_ORIGINS')
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
