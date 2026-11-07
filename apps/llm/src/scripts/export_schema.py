import argparse
import json
from pathlib import Path

from src.documents.contracts import CheckRequest, CheckResponse


SERVICE_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_DIRECTORY = SERVICE_ROOT / "schema"


def build_schemas() -> dict[str, str]:
    schemas = {
        "check_request.json": CheckRequest.model_json_schema(
            mode="validation",
        ),
        "check_response.json": CheckResponse.model_json_schema(
            mode="serialization",
        ),
    }

    return {
        filename: json.dumps(
            {
                "$schema": "https://json-schema.org/draft/2020-12/schema",
                **schema,
            },
            ensure_ascii=False,
            allow_nan=False,
            indent=2,
            sort_keys=True,
        ) + "\n"
        for filename, schema in schemas.items()
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Export the document request and response schemas.",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Check generated files without modifying them.",
    )
    arguments = parser.parse_args()

    outdated = False

    for filename, expected in build_schemas().items():
        path = SCHEMA_DIRECTORY / filename
        relative_path = path.relative_to(SERVICE_ROOT)

        if arguments.check:
            actual = (
                path.read_text(encoding="utf-8")
                if path.is_file()
                else None
            )

            if actual != expected:
                print(f"Out of date: {relative_path}")
                outdated = True
            else:
                print(f"OK: {relative_path}")

            continue

        SCHEMA_DIRECTORY.mkdir(parents=True, exist_ok=True)
        path.write_text(expected, encoding="utf-8")
        print(f"Wrote {relative_path}")

    return 1 if outdated else 0


if __name__ == "__main__":
    raise SystemExit(main())