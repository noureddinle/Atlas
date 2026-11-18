/**
 * The app's one icon set: Phosphor, drawn thin and rounded.
 *
 * Every screen imports icons from here, never from the library directly, so the
 * weight and default size stay consistent everywhere. Names are the app's own
 * (what the icon means here), mapped to the Phosphor glyph that draws it.
 *
 * - Default weight is "regular": at 14–18px it draws a ~1px hairline, the same
 *   ink as Phosphor's light weight at 24px. Pass `weight="light"` on any icon
 *   drawn at 24px or larger so its line stays just as fine.
 * - Pass `weight="fill"` for selected states (the active sidebar item).
 * - `strokeWidth` is accepted for old call sites and ignored.
 */
import { forwardRef, type ComponentType, type SVGProps } from "react";
import type { Icon as PhosphorIcon, IconWeight } from "@phosphor-icons/react";
import {
  Archive as PhArchive,
  ArrowCircleRight,
  ArrowCounterClockwise,
  ArrowDownLeft as PhArrowDownLeft,
  ArrowElbowDownLeft,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  ArrowSquareOut,
  ArrowUp as PhArrowUp,
  ArrowUpRight as PhArrowUpRight,
  ArrowsInSimple,
  ArrowsOutSimple,
  ClockCounterClockwise,
  Sparkle as PhSparkle,
  Stop as PhStop,
  ArrowsClockwise,
  ArrowsDownUp,
  ArrowsLeftRight,
  Bank,
  Bell as PhBell,
  BellRinging,
  Buildings,
  CalendarBlank,
  Cards,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  ChatText,
  Check as PhCheck,
  CheckCircle,
  Circle as PhCircle,
  CircleDashed as PhCircleDashed,
  CircleNotch,
  Clock as PhClock,
  Copy as PhCopy,
  CreditCard as PhCreditCard,
  DeviceMobile,
  DotsThree,
  DotsThreeVertical,
  DownloadSimple,
  EnvelopeSimple,
  Export,
  Eye as PhEye,
  EyeSlash,
  FileText as PhFileText,
  Fingerprint as PhFingerprint,
  Flask,
  FunnelSimple,
  GearSix,
  House as PhHouse,
  Image as PhImage,
  Info as PhInfo,
  Key,
  Laptop as PhLaptop,
  LinkSimple,
  List,
  Lock as PhLock,
  MagnifyingGlass,
  Microphone as PhMicrophone,
  Minus as PhMinus,
  Moon as PhMoon,
  NotePencil,
  Package as PhPackage,
  Palette as PhPalette,
  PaperPlaneTilt,
  PencilSimple,
  Percent as PhPercent,
  Plus as PhPlus,
  Printer as PhPrinter,
  Prohibit,
  QrCode as PhQrCode,
  RadioButton,
  Receipt as PhReceipt,
  Repeat as PhRepeat,
  Scroll,
  ShieldCheck as PhShieldCheck,
  ShieldWarning,
  SidebarSimple,
  SignOut,
  Sliders,
  SlidersHorizontal as PhSlidersHorizontal,
  Snowflake as PhSnowflake,
  Star as PhStar,
  Sun as PhSun,
  Translate,
  Trash,
  User as PhUser,
  UserMinus as PhUserMinus,
  Users as PhUsers,
  UsersThree,
  WarningCircle,
  WebhooksLogo,
  X as PhX,
  XCircle,
} from "@phosphor-icons/react/ssr";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "ref"> & {
  weight?: IconWeight;
  size?: number | string;
  /** Kept so older call sites compile; Phosphor draws its own stroke. */
  strokeWidth?: number | string;
  mirrored?: boolean;
  alt?: string;
};
export type AppIcon = ComponentType<IconProps>;

function make(Glyph: PhosphorIcon, name: string): AppIcon {
  const C = forwardRef<SVGSVGElement, IconProps>(function AppIcon(
    { weight = "regular", strokeWidth: _ignored, size = 24, ...rest },
    ref,
  ) {
    void _ignored;
    return (
      <Glyph
        ref={ref}
        weight={weight}
        size={size}
        aria-hidden={rest["aria-label"] ? undefined : true}
        data-icon={name}
        {...rest}
      />
    );
  });
  C.displayName = name;
  return C as unknown as AppIcon;
}

// Navigation & objects
export const House = make(PhHouse, "House");
export const CreditCard = make(PhCreditCard, "CreditCard");
export const Landmark = make(Bank, "Landmark");
export const WalletCards = make(Cards, "WalletCards");
export const Users = make(PhUsers, "Users");
export const UsersRound = make(UsersThree, "UsersRound");
export const User = make(PhUser, "User");
export const UserRound = make(PhUser, "UserRound");
export const UserMinus = make(PhUserMinus, "UserMinus");
export const Package = make(PhPackage, "Package");
export const Link2 = make(LinkSimple, "Link2");
export const FileText = make(PhFileText, "FileText");
export const Receipt = make(PhReceipt, "Receipt");
export const ScrollText = make(Scroll, "ScrollText");
export const Settings = make(GearSix, "Settings");
export const Settings2 = make(Sliders, "Settings2");
export const SlidersHorizontal = make(PhSlidersHorizontal, "SlidersHorizontal");
export const Building2 = make(Buildings, "Building2");
export const Webhook = make(WebhooksLogo, "Webhook");
export const Palette = make(PhPalette, "Palette");
export const Languages = make(Translate, "Languages");
export const Laptop = make(PhLaptop, "Laptop");
export const Smartphone = make(DeviceMobile, "Smartphone");
export const Printer = make(PhPrinter, "Printer");
export const QrCode = make(PhQrCode, "QrCode");
export const Snowflake = make(PhSnowflake, "Snowflake");
export const FlaskConical = make(Flask, "FlaskConical");
export const Fingerprint = make(PhFingerprint, "Fingerprint");
export const KeyRound = make(Key, "KeyRound");
export const Lock = make(PhLock, "Lock");
export const ShieldCheck = make(PhShieldCheck, "ShieldCheck");
export const ShieldAlert = make(ShieldWarning, "ShieldAlert");
export const Mail = make(EnvelopeSimple, "Mail");
export const MessageSquareText = make(ChatText, "MessageSquareText");
export const Send = make(PaperPlaneTilt, "Send");
export const Bell = make(PhBell, "Bell");
export const BellRing = make(BellRinging, "BellRing");
export const Calendar = make(CalendarBlank, "Calendar");
export const Clock = make(PhClock, "Clock");
export const Percent = make(PhPercent, "Percent");
export const Star = make(PhStar, "Star");
export const Sun = make(PhSun, "Sun");
export const Moon = make(PhMoon, "Moon");
export const ImagePlus = make(PhImage, "ImagePlus");
export const Archive = make(PhArchive, "Archive");
export const Info = make(PhInfo, "Info");
export const Sparkle = make(PhSparkle, "Sparkle");
export const History = make(ClockCounterClockwise, "History");
export const Maximize = make(ArrowsOutSimple, "Maximize");
export const Minimize = make(ArrowsInSimple, "Minimize");

// Actions
export const Plus = make(PhPlus, "Plus");
export const Minus = make(PhMinus, "Minus");
export const Mic = make(PhMicrophone, "Mic");
export const X = make(PhX, "X");
export const Check = make(PhCheck, "Check");
export const Copy = make(PhCopy, "Copy");
export const ArrowUp = make(PhArrowUp, "ArrowUp");
export const StopIcon = make(PhStop, "StopIcon");
export const Pencil = make(PencilSimple, "Pencil");
export const SquarePen = make(NotePencil, "SquarePen");
export const Trash2 = make(Trash, "Trash2");
export const Download = make(DownloadSimple, "Download");
export const Share = make(Export, "Share");
export const ExternalLink = make(ArrowSquareOut, "ExternalLink");
export const Search = make(MagnifyingGlass, "Search");
export const ListFilter = make(FunnelSimple, "ListFilter");
export const Menu = make(List, "Menu");
export const PanelLeft = make(SidebarSimple, "PanelLeft");
export const Ellipsis = make(DotsThree, "Ellipsis");
export const MoreHorizontal = make(DotsThree, "MoreHorizontal");
export const MoreVertical = make(DotsThreeVertical, "MoreVertical");
export const Eye = make(PhEye, "Eye");
export const EyeOff = make(EyeSlash, "EyeOff");
export const LogOut = make(SignOut, "LogOut");
export const RefreshCw = make(ArrowsClockwise, "RefreshCw");
export const RotateCcw = make(ArrowCounterClockwise, "RotateCcw");
export const Repeat = make(PhRepeat, "Repeat");
export const CornerDownLeft = make(ArrowElbowDownLeft, "CornerDownLeft");

// Arrows & chevrons
export const ArrowLeft = make(PhArrowLeft, "ArrowLeft");
export const ArrowRight = make(PhArrowRight, "ArrowRight");
export const ArrowUpRight = make(PhArrowUpRight, "ArrowUpRight");
export const ArrowDownLeft = make(PhArrowDownLeft, "ArrowDownLeft");
export const ArrowDownUp = make(ArrowsDownUp, "ArrowDownUp");
export const ArrowLeftRight = make(ArrowsLeftRight, "ArrowLeftRight");
export const ChevronDown = make(CaretDown, "ChevronDown");
export const ChevronUp = make(CaretUp, "ChevronUp");
export const ChevronLeft = make(CaretLeft, "ChevronLeft");
export const ChevronRight = make(CaretRight, "ChevronRight");
export const CircleArrowRight = make(ArrowCircleRight, "CircleArrowRight");

// Status
export const Circle = make(PhCircle, "Circle");
export const CircleDashed = make(PhCircleDashed, "CircleDashed");
export const CircleDot = make(RadioButton, "CircleDot");
export const CircleCheck = make(CheckCircle, "CircleCheck");
export const CircleX = make(XCircle, "CircleX");
export const CircleSlash = make(Prohibit, "CircleSlash");
export const CircleAlert = make(WarningCircle, "CircleAlert");
export const AlertCircle = make(WarningCircle, "AlertCircle");
export const Loader2 = make(CircleNotch, "Loader2");
