from openai import AsyncOpenAI, omit


class WhisperClient:
    """Transcribe audio through a shared Whisper API client."""

    def __init__(
        self,
        *,
        client: AsyncOpenAI,
        model: str,
    ) -> None:
        self._client = client
        self._model = model

    async def transcribe(
        self,
        audio_wav: bytes,
        *,
        language: str | None = None,
    ) -> str:
        if not audio_wav:
            raise ValueError("Audio must not be empty.")

        transcription = await self._client.audio.transcriptions.create(
            model=self._model,
            file=("utterance.wav", audio_wav, "audio/wav"),
            language=language if language is not None else omit,
            response_format="json",
            temperature=0.0,
        )

        return transcription.text.strip()