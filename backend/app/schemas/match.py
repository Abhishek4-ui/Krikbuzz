from typing import Literal
from pydantic import BaseModel, Field


AllowedBucket = Literal["0-5", "6-10", "11+"]


class PredictionCreateRequest(BaseModel):
    innings: int = Field(..., ge=1)
    over: int = Field(..., ge=1)
    bucket: AllowedBucket


class ChatCreateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=300)


class AskMatchRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=400)
