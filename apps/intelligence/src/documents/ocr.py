from subprocess import CalledProcessError, DEVNULL, PIPE, TimeoutExpired, run

_LANGUAGES = "fra+ara+eng"
_TIMEOUT_SECONDS = 20


class OcrError(RuntimeError):
    pass


def recognize_page_png(png: bytes) -> str:
    try:
        result = run(
            ["tesseract", "stdin", "stdout", "-l", _LANGUAGES, "--psm", "3"],
            input=png,
            stdout=PIPE,
            stderr=DEVNULL,
            timeout=_TIMEOUT_SECONDS,
            check=True,
        )
    except FileNotFoundError:
        raise OcrError("The Tesseract executable is unavailable.") from None
    except TimeoutExpired:
        raise OcrError("OCR timed out.") from None
    except CalledProcessError:
        raise OcrError("Tesseract could not recognize the page.") from None

    return result.stdout.decode("utf-8").strip()