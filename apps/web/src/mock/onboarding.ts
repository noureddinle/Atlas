// Account activation (onboarding). Mock store with the same async shape the API will have.
// Each step saves as the merchant continues, so they can leave and come back.
import { bankFromRib, onlyDigits } from "@/lib/morocco";
import { getBusiness, getProfile, updateBusiness, updatePayoutSettings } from "./settings";

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const clone = <T,>(v: T): T => structuredClone(v);

export type BusinessType = "individual" | "auto" | "company" | "association";
export type LegalForm = "sarl" | "sarlau" | "sa" | "snc" | "other";
export type OwnerRole = "manager" | "director" | "president" | "other";
export type Industry =
  | "retail"
  | "ecommerce"
  | "food"
  | "education"
  | "services"
  | "crafts"
  | "beauty"
  | "travel"
  | "events"
  | "digital"
  | "nonprofit"
  | "other";
export const INDUSTRIES: Industry[] = ["retail", "ecommerce", "food", "education", "services", "crafts", "beauty", "travel", "events", "digital", "nonprofit", "other"];

export type StepKey = "type" | "business" | "owner" | "bank" | "public" | "review";
export const STEPS: StepKey[] = ["type", "business", "owner", "bank", "public", "review"];

export type ActivationStatus = "not_started" | "in_progress" | "in_review" | "active";

export interface ActivationBusiness {
  name: string;
  industry: Industry | "";
  description: string;
  website: string;
  legalName: string;
  legalForm: LegalForm;
  ice: string;
  taxId: string;
  rc: string;
  rcCourt: string;
  regNumber: string;
  address: string;
  city: string;
}
export interface ActivationOwner {
  firstName: string;
  lastName: string;
  cnie: string;
  dob: string; // "DD / MM / YYYY"
  phone: string; // after +212, "6 12 34 56 78"
  role: OwnerRole;
}
export interface ActivationBank {
  rib: string; // 24 digits
  holder: string;
}
export interface ActivationPublic {
  descriptor: string;
  supportEmail: string;
  supportPhone: string;
}

export interface Activation {
  status: ActivationStatus;
  type: BusinessType | null;
  business: ActivationBusiness;
  owner: ActivationOwner;
  bank: ActivationBank;
  public: ActivationPublic;
  /** Steps the merchant has completed (review excluded). */
  done: StepKey[];
  contactEmail: string;
  submittedAt: string | null;
}

let state: Activation | null = null;

async function load(): Promise<Activation> {
  if (state) return state;
  // Start from what the account already knows (Settings › General and Profile)
  const [b, p] = await Promise.all([getBusiness(), getProfile()]);
  const [firstName, ...rest] = p.name.split(" ");
  state = {
    status: "not_started",
    type: null,
    business: {
      name: b.name,
      industry: "",
      description: "",
      website: b.website,
      legalName: b.legalName,
      legalForm: "sarl",
      ice: b.ice,
      taxId: b.taxId,
      rc: b.rc,
      rcCourt: b.city,
      regNumber: "",
      address: b.address,
      city: b.city,
    },
    owner: { firstName, lastName: rest.join(" "), cnie: "", dob: "", phone: p.phone.replace(/^\+212\s?/, ""), role: "manager" },
    bank: { rib: "", holder: "" },
    public: { descriptor: b.descriptor, supportEmail: b.supportEmail, supportPhone: "" },
    done: [],
    contactEmail: p.email,
    submittedAt: null,
  };
  return state;
}

export async function getActivation() {
  await wait();
  return clone(await load());
}

type Patch =
  | { step: "type"; value: BusinessType }
  | { step: "business"; value: Partial<ActivationBusiness> }
  | { step: "owner"; value: Partial<ActivationOwner> }
  | { step: "bank"; value: Partial<ActivationBank> }
  | { step: "public"; value: Partial<ActivationPublic> };

export async function saveActivationStep(patch: Patch) {
  await wait(220);
  const s = await load();
  if (s.status === "in_review" || s.status === "active") throw new Error("Activation already submitted");
  switch (patch.step) {
    case "type":
      // Changing the type changes which details are needed: ask for them again
      if (s.type && s.type !== patch.value) s.done = s.done.filter((k) => k === "type");
      s.type = patch.value;
      break;
    case "business":
      s.business = { ...s.business, ...patch.value };
      break;
    case "owner":
      s.owner = { ...s.owner, ...patch.value };
      break;
    case "bank":
      s.bank = { ...s.bank, ...patch.value };
      break;
    case "public":
      s.public = { ...s.public, ...patch.value };
      break;
  }
  if (!s.done.includes(patch.step)) s.done.push(patch.step);
  s.status = "in_progress";
  return clone(s);
}

export async function submitActivation() {
  await wait(600);
  const s = await load();
  if (STEPS.slice(0, -1).some((k) => !s.done.includes(k))) throw new Error("Some steps are incomplete");
  s.status = "in_review";
  s.submittedAt = new Date().toISOString();
  // What the merchant entered becomes the account's details
  const legal = s.type === "company" || s.type === "association";
  await updateBusiness({
    name: s.business.name,
    legalName: legal ? s.business.legalName : `${s.owner.firstName} ${s.owner.lastName}`.trim(),
    ice: s.type === "individual" ? "" : s.business.ice,
    taxId: s.type === "company" || s.type === "auto" ? s.business.taxId : "",
    rc: s.type === "company" ? s.business.rc : "",
    address: s.business.address,
    city: s.business.city,
    website: s.business.website,
    supportEmail: s.public.supportEmail,
    descriptor: s.public.descriptor,
  });
  const rib = onlyDigits(s.bank.rib);
  await updatePayoutSettings({ bank: bankFromRib(rib) ?? "Bank account", last4: rib.slice(18, 22), holder: s.bank.holder });
  return clone(s);
}

/** Test mode only: stands in for the review team approving the account. */
export async function approveActivation() {
  await wait(400);
  const s = await load();
  if (s.status === "in_review") s.status = "active";
  return clone(s);
}
