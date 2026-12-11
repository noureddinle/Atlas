from openai import AsyncOpenAI

from .contract import TextEmbeddingRequest, TextEmbeddingResponse


async def embed_texts(
    *, client: AsyncOpenAI, model: str, request: TextEmbeddingRequest
) -> TextEmbeddingResponse:
    response = await client.embeddings.create(
        model=model,
        input=request.texts,
        encoding_format="float",
    )

    if response.model != model:
        raise ValueError("The embedding service returned a different model.")

    rows = sorted(response.data, key=lambda row: row.index)
    if [row.index for row in rows] != list(range(len(request.texts))):
        raise ValueError("The embedding result must contain one vector per input.")

    vectors = [row.embedding for row in rows]
    return TextEmbeddingResponse(model=model, dimensions=len(vectors[0]), vectors=vectors)