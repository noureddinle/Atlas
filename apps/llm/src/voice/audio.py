from io import BytesIO
import wave


SAMPLE_RATE = 16_000
CHANNELS = 1
SAMPLE_WIDTH_BYTES = 2

BYTES_PER_SECOND = SAMPLE_RATE * CHANNELS * SAMPLE_WIDTH_BYTES
MAX_CHUNK_BYTES = BYTES_PER_SECOND
MAX_UTTERANCE_BYTES = BYTES_PER_SECOND * 30


class AudioBuffer:
    """Collect one bounded PCM utterance and encode it as WAV."""

    def __init__(self) -> None:
        self._pcm = bytearray()

    @property
    def duration_ms(self) -> int:
        return len(self._pcm) * 1000 // BYTES_PER_SECOND

    def append(self, chunk: bytes) -> None:
        if not chunk:
            raise ValueError("Audio chunk must not be empty.")

        if len(chunk) > MAX_CHUNK_BYTES:
            raise ValueError("Audio chunk exceeds one second.")

        if len(chunk) % SAMPLE_WIDTH_BYTES:
            raise ValueError("Audio chunk contains an incomplete PCM sample.")

        if len(self._pcm) + len(chunk) > MAX_UTTERANCE_BYTES:
            raise ValueError("Audio utterance exceeds 30 seconds.")

        self._pcm.extend(chunk)

    def to_wav(self) -> bytes:
        if not self._pcm:
            raise ValueError("No audio has been buffered.")

        with BytesIO() as output:
            with wave.open(output, "wb") as audio:
                audio.setnchannels(CHANNELS)
                audio.setsampwidth(SAMPLE_WIDTH_BYTES)
                audio.setframerate(SAMPLE_RATE)
                audio.writeframes(self._pcm)

            return output.getvalue()

    def clear(self) -> None:
        self._pcm.clear()