class AssistantUnavailable(RuntimeError):
    def __init__(self) -> None:
        super().__init__("The assistant is temporarily unavailable.")


class AssistantAccessDenied(RuntimeError):
    def __init__(self) -> None:
        super().__init__("Assistant access has expired or is no longer permitted.")


class ToolFailure(RuntimeError):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)
