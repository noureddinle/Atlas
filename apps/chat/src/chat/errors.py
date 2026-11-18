class ChatUnavailable(RuntimeError):
    def __init__(self) -> None:
        super().__init__("The chat is temporarily unavailable.")


class ChatAccessDenied(RuntimeError):
    def __init__(self) -> None:
        super().__init__("Chat access has expired or is no longer permitted.")


class ToolFailure(RuntimeError):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)
