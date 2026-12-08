from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ('ledger_api', '0001_initial'),
    ]

    operations = [
        migrations.AlterModelOptions(
            name='inventoryitem',
            options={'ordering': ['updated_at', 'id']},
        ),
    ]
