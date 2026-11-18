"use client";

// Ask Mizan (⌘J), Linear-style: a bare button in the strip under the page sheet opens a chat window
// in the sheet's bottom corner; it can grow to fill the page and keeps a history of this session's chats.
// Answers stream from the Mizan API when NEXT_PUBLIC_MIZAN_ASK_URL is set; in the preview they're worked out from the dashboard data (see lib/ask/answer.ts), and the
// composer says so.
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl";
import * as React from "react";
import {
  AlertCircle,
  ArrowUp,
  ArrowUpRight,
  Calendar,
  Check,
  Copy,
  History,
  Landmark,
  Maximize,
  Mic,
  Minimize,
  Minus,
  Package,
  Sparkle,
  SquarePen,
  StopIcon,
  X,
} from "@/components/ui/icons";
import { Kbd } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";
import { answerLocally, type AskBlock, type AskIntent } from "@/mock/ask/answer";
import { ASK_URL, streamAsk } from "@/mock/ask/client";
import { cn } from "@/lib/utils";
import { Money } from "../bits";
import { useMode } from "../providers";

type UserMsg = { id: string; role: "user"; text: string };
type BotMsg = {
  id: string;
  role: "assistant";
  state: "thinking" | "streaming" | "done" | "stopped" | "error";
  blocks: AskBlock[];
  text: string;
};
type Msg = UserMsg | BotMsg;
interface Chat {
  id: string;
  title: string;
  at: number;
  messages: Msg[];
}

const uid = () => Math.random().toString(36).slice(2, 10);
const SUGGESTIONS: { intent: AskIntent; icon: React.ReactNode }[] = [
  { intent: "week", icon: <Calendar /> },
  { intent: "attention", icon: <AlertCircle /> },
  { intent: "payout", icon: <Landmark /> },
  { intent: "products", icon: <Package /> },
];

type AskApi = ReturnType<typeof useAskState>;
const AskCtx = React.createContext<AskApi | null>(null);
function useAsk() {
  const ctx = React.useContext(AskCtx);
  if (!ctx) throw new Error("useAsk outside AskProvider");
  return ctx;
}

/** Holds the chats; the bar under the page and the window above it both read from here. */
export function AskProvider({ children }: { children: React.ReactNode }) {
  return <AskCtx.Provider value={useAskState()}>{children}</AskCtx.Provider>;
}

function useAskState() {
  const t = useTranslations("ask");
  const format = useFormatter();
  const router = useRouter();
  const { mode } = useMode();
  const [open, setOpen] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const [view, setView] = React.useState<"chat" | "history">("chat");
  const [chats, setChats] = React.useState<Chat[]>([]);
  const [currentId, setCurrentId] = React.useState<string | null>(null);
  const [input, setInput] = React.useState("");
  const abort = React.useRef<AbortController | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const chat = chats.find((c) => c.id === currentId) ?? null;
  const messages = chat?.messages ?? [];
  const busy = messages.some(
    (m) =>
      m.role === "assistant" &&
      (m.state === "thinking" || m.state === "streaming"),
  );

  const focusInput = () =>
    requestAnimationFrame(() => inputRef.current?.focus());
  const show = (v: "chat" | "history" = "chat") => {
    setOpen(true);
    setView(v);
    if (v === "chat") focusInput();
  };
  const close = () => {
    setOpen(false);
    setExpanded(false);
  };

  // ⌘J / Ctrl+J opens and closes the chat from anywhere
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setOpen((o) => {
          if (!o) focusInput();
          else setExpanded(false);
          return !o;
        });
        setView("chat");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Keep the latest message in view
  React.useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, messages.at(-1)]);

  const patchBot = (chatId: string, msgId: string, fn: (m: BotMsg) => BotMsg) =>
    setChats((cs) =>
      cs.map((c) =>
        c.id !== chatId
          ? c
          : {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId && m.role === "assistant" ? fn(m) : m,
              ),
            },
      ),
    );

  const helpers = React.useMemo(
    () => ({
      t: (key: string, values?: Record<string, string | number>) =>
        t(key as never, values as never),
      money: (minor: number) =>
        format.number(minor / 100, { style: "currency", currency: "MAD" }),
      date: (iso: string) =>
        format.dateTime(new Date(iso), { day: "numeric", month: "short" }),
    }),
    [t, format],
  );

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    setInput("");
    setView("chat");
    const chatId = chat?.id ?? uid();
    const user: UserMsg = { id: uid(), role: "user", text };
    const bot: BotMsg = {
      id: uid(),
      role: "assistant",
      state: "thinking",
      blocks: [],
      text: "",
    };
    const history = messages;
    setChats((cs) =>
      cs.some((c) => c.id === chatId)
        ? cs.map((c) =>
            c.id === chatId
              ? { ...c, at: Date.now(), messages: [...c.messages, user, bot] }
              : c,
          )
        : [
            {
              id: chatId,
              title: text.slice(0, 80),
              at: Date.now(),
              messages: [user, bot],
            },
            ...cs,
          ],
    );
    setCurrentId(chatId);
    const ctrl = new AbortController();
    abort.current = ctrl;

    try {
      if (ASK_URL) {
        const turns = [...history, user].map((m) => ({
          role: m.role,
          content:
            m.role === "user" ? m.text : m.text || blocksToText(m.blocks),
        }));
        await streamAsk(
          mode,
          turns,
          (delta) =>
            patchBot(chatId, bot.id, (m) => ({
              ...m,
              state: "streaming",
              text: m.text + delta,
            })),
          ctrl.signal,
        );
        patchBot(chatId, bot.id, (m) => ({ ...m, state: "done" }));
      } else {
        // A short beat so the reply doesn't flash in before the question has settled
        const [blocks] = await Promise.all([
          answerLocally(mode, text, helpers),
          new Promise((r) => setTimeout(r, 450)),
        ]);
        if (ctrl.signal.aborted) return;
        patchBot(chatId, bot.id, (m) => ({ ...m, state: "done", blocks }));
      }
    } catch {
      patchBot(chatId, bot.id, (m) => ({
        ...m,
        state: ctrl.signal.aborted ? "stopped" : "error",
      }));
    }
  };

  const stop = () => {
    abort.current?.abort();
    if (chat) {
      const last = chat.messages.at(-1);
      if (
        last?.role === "assistant" &&
        (last.state === "thinking" || last.state === "streaming")
      )
        patchBot(chat.id, last.id, (m) => ({ ...m, state: "stopped" }));
    }
  };

  const newChat = () => {
    stop();
    setCurrentId(null);
    setView("chat");
    focusInput();
  };
  /** × ends the conversation (it stays in history); — just hides the window */
  const endChat = () => {
    stop();
    setCurrentId(null);
    close();
  };

  const go = (href: string) => {
    setExpanded(false);
    router.push(href);
  };

  return {
    t,
    open,
    show,
    close,
    expanded,
    setExpanded,
    view,
    setView,
    chats,
    chat,
    messages,
    busy,
    input,
    setInput,
    send,
    stop,
    newChat,
    endChat,
    go,
    setCurrentId,
    focusInput,
    inputRef,
    scrollRef,
  };
}

/** In the strip under the page sheet, like Linear's Agent button: bare, part of the frame. */
export function AskBar() {
  const { t, open, show, close, view } = useAsk();
  return (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={() => (open && view === "chat" ? close() : show("chat"))}
        aria-expanded={open}
        title={`${t("title")} · ⌘J`}
        className={cn(
          "flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] text-fg-muted transition-colors hover:bg-sidebar-hover hover:text-fg",
          open && view === "chat" && "bg-sidebar-active text-fg",
        )}
      >
        <Sparkle className="size-4" />
        {t("title")}
      </button>
      <button
        type="button"
        onClick={() => (open && view === "history" ? close() : show("history"))}
        aria-label={t("history")}
        title={t("history")}
        className={cn(
          "grid size-7 place-items-center rounded-md text-fg-muted transition-colors hover:bg-sidebar-hover hover:text-fg",
          open && view === "history" && "bg-sidebar-active text-fg",
        )}
      >
        <History className="size-4" />
      </button>
    </div>
  );
}

/** The chat window, anchored to the bottom corner of the page sheet, right above the bar. */
export function AskWindow() {
  const {
    t,
    open,
    show,
    close,
    expanded,
    setExpanded,
    view,
    setView,
    chats,
    chat,
    messages,
    busy,
    input,
    setInput,
    send,
    stop,
    newChat,
    endChat,
    go,
    setCurrentId,
    focusInput,
    inputRef,
    scrollRef,
  } = useAsk();
  void show;
  const sectionRef = React.useRef<HTMLElement>(null);
  // History has no input to focus: focus the window itself so Escape still closes it
  React.useEffect(() => {
    if (open && view === "history") sectionRef.current?.focus();
  }, [open, view]);
  if (!open) return null;
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={t("title")}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          if (expanded) setExpanded(false);
          else close();
        }
      }}
      className={cn(
        "ask-in absolute z-30 flex flex-col overflow-hidden rounded-xl bg-popover shadow-pop outline-none",
        "max-md:fixed max-md:inset-0 max-md:z-50 max-md:h-auto max-md:max-h-none max-md:w-auto max-md:rounded-none",
        expanded
          ? "inset-3"
          : cn(
              "bottom-3 end-3 max-h-[min(620px,calc(100%-1.5rem))] w-[min(440px,calc(100%-1.5rem))]",
              // a conversation gets the full height; the empty state and history fit their content
              view === "chat" &&
                messages.length > 0 &&
                "h-[min(620px,calc(100%-1.5rem))]",
            ),
      )}
    >
      {/* Header, as in Linear: the chat's title, then minimize, expand and close */}
      <header className="flex h-12 shrink-0 items-center gap-0.5 ps-4 pe-2">
        <h2 className="min-w-0 flex-1 truncate text-[14px] font-medium" dir="auto">
          {view === "history" ? t("history") : (chat?.title ?? t("title"))}
        </h2>
        <HeadButton label={t("minimize")} onClick={close}>
          <Minus />
        </HeadButton>
        <HeadButton label={expanded ? t("collapse") : t("expand")} onClick={() => setExpanded((x) => !x)} className="max-md:hidden">
          {expanded ? <Minimize /> : <Maximize />}
        </HeadButton>
        <HeadButton label={t("endChat")} onClick={endChat}>
          <X />
        </HeadButton>
      </header>

      {view === "history" ? (
        <HistoryList
          onNew={newChat}
          chats={chats}
          onPick={(id) => {
            setCurrentId(id);
            setView("chat");
            focusInput();
          }}
        />
      ) : (
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            expanded && "mx-auto w-full max-w-[760px]",
          )}
        >
          {messages.length === 0 ? (
            // Empty: a line about what it can do, the composer, then suggestions (Linear's layout)
            <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto px-2 pb-2">
              <Composer
                ref={inputRef}
                value={input}
                onChange={setInput}
                onSend={() => send(input)}
                onStop={stop}
                busy={busy}
                placeholder={t("placeholder")}
              />
              <ul className="mt-1.5 flex flex-col">
                {SUGGESTIONS.map((s) => (
                  <li key={s.intent}>
                    <button
                      type="button"
                      onClick={() => send(t(`suggest.${s.intent}.q`))}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-[13px] transition-colors hover:bg-soft [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-muted"
                    >
                      {s.icon}
                      <span className="min-w-0 truncate">
                        <span className="text-fg">
                          {t(`suggest.${s.intent}.q`)}
                        </span>
                        <span className="text-fg-subtle">
                          {" "}
                          — {t(`suggest.${s.intent}.d`)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <Note />
            </div>
          ) : (
            <>
              <div
                ref={scrollRef}
                className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1"
              >
                <div className="flex flex-col gap-5">
                  {messages.map((m) =>
                    m.role === "user" ? (
                      <div key={m.id} className="flex justify-end">
                        <p
                          dir="auto"
                          className="max-w-[80%] whitespace-pre-wrap rounded-xl bg-soft px-3.5 py-2.5 text-start text-[14px] text-fg"
                        >
                          {m.text}
                        </p>
                      </div>
                    ) : (
                      <Answer
                        key={m.id}
                        msg={m}
                        onGo={go}
                        onRetry={() => {
                          const q = [...messages]
                            .reverse()
                            .find((x) => x.role === "user") as
                            UserMsg | undefined;
                          if (q) void send(q.text);
                        }}
                      />
                    ),
                  )}
                </div>
              </div>
              <div className="shrink-0 px-2 pb-2">
                <Composer
                  ref={inputRef}
                  value={input}
                  onChange={setInput}
                  onSend={() => send(input)}
                  onStop={stop}
                  busy={busy}
                  placeholder={t("followUp")}
                />
                <Note />
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Note() {
  const t = useTranslations("ask");
  return (
    <p className="mt-2 text-center text-[11px] text-fg-subtle">
      {ASK_URL ? t("noteLive") : t("notePreview")}
    </p>
  );
}

function HeadButton({
  label,
  onClick,
  children,
  disabled,
  active,
  className,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-soft hover:text-fg disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
        active && "bg-soft text-fg",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Browser dictation (Web Speech API): fills the composer as you speak, you review, then send. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;
const SPEECH_LANG: Record<string, string> = { en: "en-US", fr: "fr-FR", ar: "ar-MA" };

function useDictation(value: string, onChange: (v: string) => void) {
  const locale = useLocale();
  const [supported, setSupported] = React.useState(false);
  const [listening, setListening] = React.useState(false);
  const [error, setError] = React.useState<"blocked" | "failed" | null>(null);
  const rec = React.useRef<Recognition | null>(null);
  const base = React.useRef("");
  const valueRef = React.useRef(value);
  valueRef.current = value;

  // Checked after mount so the server and first client render agree
  React.useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    setSupported(!!(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    return () => rec.current?.abort();
  }, []);
  React.useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(id);
  }, [error]);

  const start = () => {
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = SPEECH_LANG[locale] ?? "en-US";
    r.interimResults = true;
    r.continuous = true;
    base.current = valueRef.current.trim() ? valueRef.current.trimEnd() + " " : "";
    r.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      onChange(base.current + said.trimStart());
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setError("blocked");
      else if (e.error !== "aborted" && e.error !== "no-speech") setError("failed");
    };
    r.onend = () => {
      setListening(false);
      rec.current = null;
    };
    rec.current = r;
    setError(null);
    try {
      r.start();
      setListening(true);
    } catch {
      setError("failed");
    }
  };
  const stop = () => rec.current?.stop();
  return { supported, listening, error, start, stop };
}

const Composer = React.forwardRef<
  HTMLTextAreaElement,
  {
    value: string;
    onChange: (v: string) => void;
    onSend: () => void;
    onStop: () => void;
    busy: boolean;
    placeholder: string;
  }
>(function Composer({ value, onChange, onSend, onStop, busy, placeholder }, ref) {
  const t = useTranslations("ask");
  const local = React.useRef<HTMLTextAreaElement | null>(null);
  const voice = useDictation(value, onChange);
  // Grow with the text, up to about six lines
  React.useLayoutEffect(() => {
    const el = local.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [value]);
  const submit = () => {
    if (voice.listening) voice.stop();
    onSend();
  };
  const hasText = !!value.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn(
        "rounded-xl border bg-bg-subtle transition-colors",
        voice.listening ? "border-border-input-hover" : "border-border focus-within:border-border-input-hover",
      )}
    >
      <textarea
        ref={(el) => {
          local.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        dir="auto"
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
          if (e.key === "Escape" && voice.listening) {
            e.stopPropagation();
            voice.stop();
          }
        }}
        placeholder={voice.listening ? t("listening") : placeholder}
        aria-label={placeholder}
        className="block max-h-[150px] min-h-[52px] w-full resize-none bg-transparent px-3.5 pt-3 text-[14px] text-fg outline-none placeholder:text-fg-subtle"
      />
      <div className="flex items-center gap-1 px-2 pb-2">
        {/* Left: what the microphone is doing */}
        <div className="min-w-0 flex-1 ps-1.5 text-[12px]" aria-live="polite">
          {voice.listening ? (
            <span className="flex items-center gap-2 text-fg-muted">
              <span className="ask-bars" aria-hidden>
                <i />
                <i />
                <i />
                <i />
              </span>
              {t("listening")}
            </span>
          ) : voice.error ? (
            <span className="text-danger">{t(voice.error === "blocked" ? "voiceBlocked" : "voiceFailed")}</span>
          ) : null}
        </div>
        {voice.supported && !busy && (
          <button
            type="button"
            onClick={() => (voice.listening ? voice.stop() : voice.start())}
            aria-pressed={voice.listening}
            aria-label={voice.listening ? t("voiceStop") : t("voice")}
            title={voice.listening ? t("voiceStop") : t("voice")}
            className={cn(
              "relative grid size-8 place-items-center rounded-full transition-colors [&_svg]:size-4",
              voice.listening ? "bg-danger-soft text-danger-icon" : "text-fg-muted hover:bg-soft hover:text-fg",
            )}
          >
            {voice.listening && <span aria-hidden className="ask-ping absolute inset-0 rounded-full" />}
            <Mic weight={voice.listening ? "fill" : "regular"} />
          </button>
        )}
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label={t("stop")}
            title={t("stop")}
            className="grid size-8 place-items-center rounded-full bg-fg text-bg transition-opacity hover:opacity-85"
          >
            <StopIcon weight="fill" className="size-3" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!hasText}
            aria-label={t("send")}
            title={t("send")}
            className="grid size-8 place-items-center rounded-full bg-accent text-accent-fg transition-colors hover:bg-accent-hover disabled:bg-soft disabled:text-fg-subtle"
          >
            <ArrowUp weight="bold" className="size-4" />
          </button>
        )}
      </div>
    </form>
  );
});

function Answer({
  msg,
  onGo,
  onRetry,
}: {
  msg: BotMsg;
  onGo: (href: string) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("ask");
  const [copied, setCopied] = React.useState(false);
  if (msg.state === "thinking")
    return <p className="ask-shimmer text-[14px]">{t("thinking")}</p>;
  if (msg.state === "error")
    return (
      <p className="text-[13.5px] text-fg-muted">
        {t("error")}{" "}
        <button
          type="button"
          onClick={onRetry}
          className="font-medium text-fg underline-offset-2 hover:underline"
        >
          {t("retry")}
        </button>
      </p>
    );
  const plain = msg.text || blocksToText(msg.blocks);
  return (
    <div className="group/a flex flex-col gap-2.5 text-[14px] leading-relaxed text-fg-secondary">
      {msg.text
        ? msg.text.split(/\n{2,}/).map((p, i) => (
            <p key={i} dir="auto" className="whitespace-pre-wrap text-start">
              <Rich text={p} />
            </p>
          ))
        : msg.blocks.map((b, i) =>
            b.type === "text" ? (
              <p key={i} dir="auto" className="text-start">
                <Rich text={b.text} />
              </p>
            ) : b.type === "rows" ? (
              <ul
                key={i}
                className="divide-y divide-border rounded-xl border border-border"
              >
                {b.rows.map((r, j) => {
                  const inner = (
                    <>
                      <span className="min-w-0 flex-1">
                        <span dir="auto" className="block truncate text-start">
                          {r.label}
                        </span>
                        {r.sub && (
                          <span className="block truncate text-[12px] text-fg-muted">
                            {r.sub}
                          </span>
                        )}
                      </span>
                      {r.amount != null ? (
                        <Money value={r.amount} className="shrink-0" />
                      ) : (
                        <span className="shrink-0">{r.value}</span>
                      )}
                    </>
                  );
                  return (
                    <li key={j}>
                      {r.href ? (
                        <button
                          type="button"
                          onClick={() => onGo(r.href!)}
                          className="flex w-full items-center gap-3 px-3 py-2 text-start transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-bg-subtle"
                        >
                          {inner}
                        </button>
                      ) : (
                        <div className="flex items-center gap-3 px-3 py-2">
                          {inner}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div key={i} className="flex flex-wrap gap-1.5">
                {b.items.map((a) => (
                  <button
                    key={a.href}
                    type="button"
                    onClick={() => onGo(a.href)}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-soft px-2.5 text-[13px] text-fg-secondary transition-colors hover:bg-soft-hover hover:text-fg"
                  >
                    {a.label}
                    <ArrowUpRight className="size-3 rtl:-scale-x-100" />
                  </button>
                ))}
              </div>
            ),
          )}
      {msg.state === "stopped" && (
        <p className="text-[12px] text-fg-subtle">{t("stopped")}</p>
      )}
      {msg.state === "done" && plain && (
        <div className="-ms-1.5 flex opacity-0 transition-opacity group-hover/a:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            aria-label={t("copy")}
            title={t("copy")}
            onClick={() => {
              void navigator.clipboard?.writeText(plain);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="grid size-7 place-items-center rounded-md text-fg-subtle hover:bg-soft hover:text-fg [&_svg]:size-3.5"
          >
            {copied ? <Check /> : <Copy />}
          </button>
        </div>
      )}
    </div>
  );
}

/** **bold** spans, nothing else: answers stay plain and readable */
function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <strong key={i} className="font-medium text-fg">
            {p}
          </strong>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        ),
      )}
    </>
  );
}

function blocksToText(blocks: AskBlock[]) {
  return blocks
    .map((b) =>
      b.type === "text"
        ? b.text.replace(/\*\*/g, "")
        : b.type === "rows"
          ? b.rows
              .map(
                (r) =>
                  `- ${r.label}${r.sub ? ` (${r.sub})` : ""}${r.amount != null ? `: ${(r.amount / 100).toFixed(2)} MAD` : r.value ? `: ${r.value}` : ""}`,
              )
              .join("\n")
          : "",
    )
    .filter(Boolean)
    .join("\n\n");
}

function HistoryList({
  chats,
  onPick,
  onNew,
}: {
  chats: Chat[];
  onPick: (id: string) => void;
  onNew: () => void;
}) {
  const t = useTranslations("ask");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  if (!chats.length)
    return (
      <div className="grid min-h-[220px] flex-1 place-items-center p-6 text-center">
        <div>
          <p className="text-[13px] text-fg-secondary">{t("noHistory")}</p>
          <p className="mt-1 text-[12px] text-fg-subtle">{t("historyNote")}</p>
        </div>
      </div>
    );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      <button
        type="button"
        onClick={onNew}
        className="mb-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[13px] text-fg transition-colors hover:bg-soft [&_svg]:size-4 [&_svg]:text-fg-muted"
      >
        <SquarePen />
        {t("newChat")}
      </button>
      <ul>
        {[...chats]
          .sort((a, b) => b.at - a.at)
          .map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onPick(c.id)}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start text-[13px] transition-colors hover:bg-soft"
              >
                <span dir="auto" className="min-w-0 flex-1 truncate text-start">
                  {c.title}
                </span>
                <span className="shrink-0 text-[12px] text-fg-subtle">
                  {format.relativeTime(c.at, now)}
                </span>
              </button>
            </li>
          ))}
      </ul>
      <p className="px-2.5 pt-2 text-[11px] text-fg-subtle">
        {t("historyNote")}
      </p>
    </div>
  );
}
