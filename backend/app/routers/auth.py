from fastapi import APIRouter, Depends, HTTPException, Request, status
from pymongo.errors import DuplicateKeyError

from app.database import get_db
from app.dependencies import get_current_user, serialize_user
from app.models.documents import USERS_COLLECTION, build_user_doc
from app.schemas.auth import AuthResponse, LoginRequest, SignupRequest, UserPublic
from app.utils.redis_client import redis_manager
from app.utils.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest, request: Request) -> AuthResponse:
    client_ip = request.client.host if request.client else "unknown"
    allowed = await redis_manager.check_rate_limit(f"rl:signup:{client_ip}", limit=20, window_seconds=60)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many signup attempts. Please wait a minute and try again.",
        )

    db = get_db()
    email = payload.email.strip().lower()
    existing = await db[USERS_COLLECTION].find_one({"email": email})
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    # Always assign role='fan' on signup; never allow self-escalation to admin.
    password_hash = hash_password(payload.password)
    user_doc = build_user_doc(
        name=payload.name,
        email=email,
        password_hash=password_hash,
        role="fan",
    )
    try:
        await db[USERS_COLLECTION].insert_one(user_doc)
    except DuplicateKeyError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    token = create_access_token(
        user_id=user_doc["_id"],
        email=user_doc["email"],
        name=user_doc["name"],
        role=user_doc["role"],
    )
    return AuthResponse(
        token=token,
        user=UserPublic(**serialize_user(user_doc)),
    )


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, request: Request) -> AuthResponse:
    client_ip = request.client.host if request.client else "unknown"
    email = payload.email.strip().lower()
    allowed = await redis_manager.check_rate_limit(
        f"rl:login:{client_ip}:{email}", limit=15, window_seconds=60
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please wait before trying again.",
        )

    db = get_db()
    user = await db[USERS_COLLECTION].find_one({"email": email})
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(
        user_id=user["_id"],
        email=user["email"],
        name=user["name"],
        role=user["role"],
    )
    return AuthResponse(
        token=token,
        user=UserPublic(**serialize_user(user)),
    )


@router.get("/me", response_model=UserPublic)
async def me(current_user: dict = Depends(get_current_user)) -> UserPublic:
    return UserPublic(**serialize_user(current_user))


@router.post("/logout")
async def logout(current_user: dict = Depends(get_current_user)) -> dict:
    # JWT is stateless; client clears token. Endpoint confirms valid session logout.
    return {"status": "logged_out", "user_id": current_user["_id"]}
