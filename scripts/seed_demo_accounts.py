"""Add public test accounts to a development demo database."""

import argparse
import json
import os

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from api.accounts import AccountStore
from api.database import Database
from api.product_models import Account
from api.product_schemas import RegisterBody
from api.settings import Settings
from api.store import StoreError

DEMO_ACCOUNTS = (
    RegisterBody(email="test123@example.test", display_name="test123", password="test123-demo!"),
    RegisterBody(email="test456@example.test", display_name="test456", password="test456-demo!"),
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    database = None
    try:
        settings = Settings.from_env()
        if settings.environment != "development" or settings.model_mode != "demo":
            parser.exit(1, "Demo accounts require API_ENV=development and API_MODEL_MODE=demo.\n")

        database = Database(settings.database_url.get_secret_value())
        store = AccountStore(database, settings)
        created = 0
        for body in DEMO_ACCOUNTS:
            with database.session() as session:
                existing = session.scalar(select(Account.id).where(Account.email == body.email))
            if existing:
                continue
            try:
                store.register(body, remote="demo-account-seed")
            except StoreError as error:
                if error.code != "account_exists":
                    raise
            else:
                created += 1

        print(json.dumps({"created": created, "existing": len(DEMO_ACCOUNTS) - created}))
        return 0
    except StoreError as error:
        parser.exit(1, f"Demo account seed failed ({error.code}).\n")
    except (ValueError, SQLAlchemyError):
        parser.exit(1, "Demo account seed failed. Check settings and start the demo backend.\n")
    finally:
        if database is not None:
            database.close()


if __name__ == "__main__":
    raise SystemExit(main())
