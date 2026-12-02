import os
from urllib.parse import quote_plus
from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev")
    _user = quote_plus(os.getenv("MYSQL_USER", "root"))
    _password = quote_plus(os.getenv("MYSQL_PASSWORD", ""))
    SQLALCHEMY_DATABASE_URI = os.getenv("SQLALCHEMY_DATABASE_URI") or (
        f"mysql+pymysql://{_user}:{_password}@"
        f"{os.getenv('MYSQL_HOST', '127.0.0.1')}:"
        f"{os.getenv('MYSQL_PORT', '3306')}/"
        f"{os.getenv('MYSQL_DATABASE', 'expense_tracker')}"
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
