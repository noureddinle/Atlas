import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface LinkItem {
  label: string;
  href: string;
}
interface MenuItem {
  title: string;
  body: string;
  href: string;
}
interface Props {
  menuLabel: string;
  menu: readonly MenuItem[];
  links: readonly LinkItem[];
  promo: { title: string; body: string; cta: string; href: string };
  login: LinkItem;
  cta: LinkItem;
}

const linkClass =
  'flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-[15px] font-medium text-muted transition-colors hover:bg-tint hover:text-ink';

/**
 * Floating navigation. A compact pill that expands into a panel when the cursor
 * moves onto it (or when "Product" / the menu button is pressed), and folds back
 * when the cursor leaves. Escape closes it.
 */
export default function NavBar({ menuLabel, menu, links, promo, login, cta }: Props) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const reduce = useReducedMotion();

  const openNow = () => {
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const closeSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 160);
  };
  const close = () => {
    window.clearTimeout(closeTimer.current);
    setOpen(false);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(closeTimer.current);
    };
  }, []);

  // Hover only applies to a mouse; touch uses the menu button.
  const onEnter = (event: PointerEvent) => event.pointerType === 'mouse' && openNow();
  const onLeave = (event: PointerEvent) => event.pointerType === 'mouse' && closeSoon();
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3 sm:top-4 sm:px-5">
      <header
        onPointerEnter={onEnter}
        onPointerLeave={onLeave}
        onBlur={onBlur}
        className={`pointer-events-auto w-full max-w-[1120px] overflow-hidden rounded-[22px] border border-white/70 text-ink shadow-[0_1px_0_rgb(39_39_53/0.04),0_14px_44px_rgb(39_39_53/0.14)] backdrop-blur-xl transition-colors duration-300 ${open ? 'bg-white/[0.97]' : 'bg-white/85'}`}
      >
        <nav aria-label="Main" className="flex h-16 items-center justify-between gap-3 pl-5 pr-2.5">
          <a href="#top" onClick={close} className="flex h-11 items-center text-[22px] font-semibold tracking-[-0.02em]">
            Atlas
          </a>

          <div className="hidden items-center gap-0.5 md:flex">
            <button
              type="button"
              aria-expanded={open}
              aria-controls="nav-panel"
              onClick={() => (open ? close() : openNow())}
              className={`${linkClass} cursor-pointer border-0 bg-transparent font-[inherit] ${open ? 'bg-tint text-ink' : ''}`}
            >
              {menuLabel}
              <motion.svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                animate={{ rotate: open ? 180 : 0 }}
                transition={{ duration: reduce ? 0 : 0.25 }}
              >
                <path d="M3.5 5.5 7 9l3.5-3.5" />
              </motion.svg>
            </button>
            {links.map((link) => (
              <a key={link.label} href={link.href} onClick={close} className={linkClass}>
                {link.label}
              </a>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <a href={login.href} className={`${linkClass} hidden sm:flex`}>
              {login.label}
            </a>
            <a
              href={cta.href}
              onClick={close}
              className="flex h-11 items-center rounded-[14px] bg-cedar px-[18px] text-[15px] font-medium text-white transition-opacity hover:opacity-90"
            >
              {cta.label}
            </a>
            <button
              type="button"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="nav-panel"
              onClick={() => (open ? close() : openNow())}
              className="flex size-11 cursor-pointer items-center justify-center rounded-xl border-0 bg-transparent text-ink md:hidden"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                {open ? <path d="M5 5l10 10M15 5 5 15" /> : <path d="M3.5 7h13M3.5 13h13" />}
              </svg>
            </button>
          </div>
        </nav>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id="nav-panel"
              key="panel"
              className="overflow-hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.36, ease: [0.2, 0.7, 0.2, 1] }}
            >
              <div className="grid gap-2 border-t border-line p-2.5 md:grid-cols-[1fr_300px]">
                <div className="grid content-start gap-0.5 sm:grid-cols-2">
                  {menu.map((item) => (
                    <a
                      key={item.title}
                      href={item.href}
                      onClick={close}
                      className="flex flex-col gap-0.5 rounded-2xl px-4 py-3.5 transition-colors hover:bg-tint"
                    >
                      <span className="text-[15.5px] font-medium text-ink">{item.title}</span>
                      <span className="text-sm leading-[1.45] text-muted">{item.body}</span>
                    </a>
                  ))}
                </div>

                <div className="flex flex-col justify-between gap-6 rounded-2xl bg-cedar p-5 text-white">
                  <div className="flex flex-col gap-1.5">
                    <div className="text-lg font-[520] leading-[1.3]">{promo.title}</div>
                    <div className="text-sm leading-[1.5] text-white/80">{promo.body}</div>
                  </div>
                  <a
                    href={promo.href}
                    onClick={close}
                    className="flex h-11 items-center self-start rounded-xl bg-white px-4 text-[15px] font-medium text-ink"
                  >
                    {promo.cta}
                  </a>
                </div>

                <div className="flex flex-wrap gap-x-1 px-1 pb-1 md:hidden">
                  {[...links, login].map((link) => (
                    <a key={link.label} href={link.href} onClick={close} className={linkClass}>
                      {link.label}
                    </a>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>
    </div>
  );
}
