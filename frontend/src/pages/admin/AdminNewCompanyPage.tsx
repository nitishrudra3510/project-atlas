import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactNode, type ReactElement } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Plus, Trash2 } from "lucide-react";
import { adminApi, discoveryApi, type SavedCompanyDraft } from "../../api/atlas";
import { ApiError, errorMessage } from "../../api/client";
import type { FilterOptions, Industry } from "../../api/types";
import { PageHeading } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { useToast } from "../../components/Toast";
import { isCountryCode } from "../../lib/format";

type LocationRow = {
  key: string;
  location_name: string;
  location_type: "headquarters" | "regional_headquarters" | "operating_office" | "registered_office" | "other";
  country_code: string;
  locality: string;
  region: string;
  address_line_1: string;
  address_line_2: string;
  postal_code: string;
  is_headquarters: boolean;
  source_key: string;
};
type OfferingRow = { name: string; offering_type: "product" | "service"; description: string; source_key: string };
type ContactRow = { contact_type: "email" | "phone"; value: string; label: string; location_key: string; source_key: string };
type SourceRow = {
  key: string;
  name: string;
  url: string;
  source_type: "registry" | "company_website" | "filing" | "news" | "other";
  platform: string;
  publisher: string;
  source_quality: "high" | "medium" | "limited";
  accessed_at: string;
  published_at: string;
  information_supported: string;
  evidence_notes: string;
};
type SocialRow = { name: string; url: string };

const LEGACY_DRAFT_KEY = "project-atlas.manual-company-draft";
const EMPTY_LOCATION: LocationRow = {
  key: "location-1", location_name: "", location_type: "other", country_code: "", locality: "",
  region: "", address_line_1: "", address_line_2: "", postal_code: "", is_headquarters: false, source_key: "",
};
const EMPTY_SOURCE: SourceRow = {
  key: "source-1", name: "", url: "", source_type: "company_website", platform: "",
  publisher: "", source_quality: "medium", accessed_at: "", published_at: "",
  information_supported: "", evidence_notes: "",
};

interface Draft extends Record<string, unknown> {
  display_name: string;
  legal_name: string;
  alternative_names: string;
  website: string;
  logo_url: string;
  logo_source_url: string;
  registration_number: string;
  registration_country_code: string;
  parent_company_id: string;
  description: string;
  detailed_description: string;
  mission_vision: string;
  main_business_activities: string;
  target_customers: string;
  specializations: string;
  founded_year: string;
  founded_year_basis: string;
  employee_range: string;
  employee_range_basis: string;
  employee_count_as_stated: string;
  ownership_type: string;
  linkedin_url: string;
  careers_page_url: string;
  product_website_url: string;
  contact_page_url: string;
  limitations: string;
  subcategory_id: string;
  secondary_subcategory_ids: string[];
  business_types: string[];
  locations: LocationRow[];
  offerings: OfferingRow[];
  contacts: ContactRow[];
  sources: SourceRow[];
  social_profiles: SocialRow[];
  identity_status: "verified" | "unverified" | "rejected";
  identity_source_key: string;
  identity_basis: string;
  verification_status: "verified" | "partially_verified" | "pending" | "unverified" | "rejected";
  verification_source_key: string;
  verification_notes: string;
}

const initialDraft = (): Draft => ({
  display_name: "", legal_name: "", alternative_names: "", website: "", logo_url: "", logo_source_url: "",
  registration_number: "", registration_country_code: "", parent_company_id: "",
  description: "", detailed_description: "", mission_vision: "", main_business_activities: "",
  target_customers: "", specializations: "", founded_year: "", founded_year_basis: "",
  employee_range: "", employee_range_basis: "", employee_count_as_stated: "", ownership_type: "",
  linkedin_url: "", careers_page_url: "", product_website_url: "", contact_page_url: "",
  limitations: "", subcategory_id: "", secondary_subcategory_ids: [], business_types: [],
  locations: [], offerings: [], contacts: [], sources: [], social_profiles: [],
  identity_status: "unverified", identity_source_key: "", identity_basis: "",
  verification_status: "unverified", verification_source_key: "", verification_notes: "",
});

function legacyDraft(): Draft | null {
  try {
    const stored = localStorage.getItem(LEGACY_DRAFT_KEY);
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    return { ...initialDraft(), ...parsed };
  } catch {
    return null;
  }
}

function removeLegacyDraft() {
  try {
    localStorage.removeItem(LEGACY_DRAFT_KEY);
  } catch {
    // Browser storage may be unavailable.
  }
}

function lines(value: string) {
  return value.split(/\n|,/).map((item) => item.trim()).filter(Boolean);
}
function validHttp(value: string) {
  if (!value) return true;
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; } catch { return false; }
}
function uuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function AdminNewCompanyPage() {
  useDocumentTitle("Add a company");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const resumeDraftOnLoad = useRef(searchParams.get("draft") === "resume");
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const savedDraftRef = useRef(JSON.stringify(initialDraft()));
  const savedDraftVersionRef = useRef<string | null>(null);
  const [availableDraft, setAvailableDraft] = useState<SavedCompanyDraft | null>(null);
  const [draftMode, setDraftMode] = useState<"loading" | "choose" | "new" | "resume">("loading");
  const [publishDraftOnCreate, setPublishDraftOnCreate] = useState(false);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const submitting = useRef(false);
  const duplicateRequestVersion = useRef(0);
  const [matches, setMatches] = useState<Array<{ id: string; display_name: string; archived: boolean; matched_fields: string[] }>>([]);
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const { data, error, reload } = useApi("new-company", async (signal) => {
    const [industries, options, storedDraft] = await Promise.all([
      discoveryApi.industries(signal),
      discoveryApi.filters(signal),
      adminApi.getCompanyDraft(signal),
    ]);
    if (storedDraft) {
      removeLegacyDraft();
      return { industries, options, savedDraft: storedDraft, migratedDraft: null };
    }
    const oldDraft = legacyDraft();
    if (oldDraft) {
      const saved = await adminApi.saveCompanyDraft(oldDraft);
      removeLegacyDraft();
      return {
        industries,
        options,
        savedDraft: null,
        migratedDraft: { draft: oldDraft, updated_at: saved.updated_at, version: saved.version },
      };
    }
    return { industries, options, savedDraft: null, migratedDraft: null };
  });

  useEffect(() => {
    if (!data) return;
    setAvailableDraft(data.savedDraft ?? data.migratedDraft);
    if (data.savedDraft) {
      if (resumeDraftOnLoad.current) {
        const restored = { ...initialDraft(), ...data.savedDraft.draft };
        setDraft(restored);
        savedDraftRef.current = JSON.stringify(restored);
        savedDraftVersionRef.current = data.savedDraft.version;
        setPublishDraftOnCreate(false);
        setDraftMode("resume");
        setSearchParams({}, { replace: true });
      } else {
        const empty = initialDraft();
        setDraft(empty);
        savedDraftRef.current = JSON.stringify(empty);
        savedDraftVersionRef.current = null;
        setPublishDraftOnCreate(false);
        setDraftMode("choose");
      }
    } else if (data.migratedDraft) {
      const restored = { ...initialDraft(), ...data.migratedDraft.draft };
      setDraft(restored);
      savedDraftRef.current = JSON.stringify(restored);
      savedDraftVersionRef.current = data.migratedDraft.version;
      setDraftMode("resume");
    } else {
      const empty = initialDraft();
      setDraft(empty);
      savedDraftRef.current = JSON.stringify(empty);
      savedDraftVersionRef.current = null;
      setDraftMode("new");
    }
  }, [data, setSearchParams]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(draft) !== savedDraftRef.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [draft]);

  const set = (name: keyof Draft, value: unknown) => {
    if (name === "display_name" || name === "legal_name" || name === "website" || name === "registration_number" || name === "registration_country_code") {
      duplicateRequestVersion.current += 1;
      setMatches([]);
      setDuplicateAcknowledged(false);
    }
    setDraft((current) => ({ ...current, [name]: value }));
  };
  const steps = ["Basic", "Overview", "Classification", "Locations", "Offerings & contacts", "Sources & evidence", "Verification", "Review"];

  if (error) return <div className="card"><p role="alert">{errorMessage(error)}</p><button className="button button-secondary" onClick={() => void reload()}>Try again</button></div>;
  if (!data || draftMode === "loading") return <p role="status">Loading form…</p>;

  const industries = data.industries as Industry[];
  const options = data.options as FilterOptions;
  const subcategoryOptions = industries.flatMap((industry) => industry.subcategories.map((subcategory) => ({ ...subcategory, industry })));

  const validateStep = (): boolean => {
    const found: Record<string, string> = {};
    if (step === 0) {
      if (!draft.display_name.trim()) found.display_name = "Company name is required";
      if (!validHttp(draft.website)) found.website = "Enter a valid http(s) website";
      if (!validHttp(draft.logo_url)) found.logo_url = "Enter a valid logo URL";
      if (draft.logo_url && !draft.logo_source_url) found.logo_source_url = "Give the page where the logo was found";
      if (draft.registration_country_code && !isCountryCode(draft.registration_country_code.toUpperCase())) found.registration_country_code = "Enter a two-letter country code";
      if (draft.parent_company_id && !uuid(draft.parent_company_id)) found.parent_company_id = "Enter a valid parent company UUID";
    }
    if (step === 1) {
      if (!validHttp(draft.linkedin_url)) found.linkedin_url = "Enter a valid LinkedIn URL";
      if (!validHttp(draft.careers_page_url)) found.careers_page_url = "Enter a valid careers URL";
      if (!validHttp(draft.product_website_url)) found.product_website_url = "Enter a valid product URL";
      if (!validHttp(draft.contact_page_url)) found.contact_page_url = "Enter a valid contact URL";
      if (draft.founded_year) {
        const year = Number(draft.founded_year);
        if (!Number.isInteger(year) || year < 1000 || year > new Date().getUTCFullYear()) found.founded_year = "Enter a valid founded year";
        if (!draft.founded_year_basis.trim()) found.founded_year_basis = "State the basis for the founded year";
      }
      if (draft.employee_range && (!draft.employee_range_basis.trim() || !draft.employee_count_as_stated.trim())) {
        found.employee_range_basis = "Employee range and headcount both require the source basis";
      }
    }
    if (step === 2 && !draft.subcategory_id) found.subcategory_id = "Choose a primary subcategory";
    if (step === 3) {
      const primaryCount = draft.locations.filter((location) => location.is_headquarters).length;
      if (primaryCount > 1) found.locations = "Only one location can be the primary headquarters";
      for (const location of draft.locations) {
        if (!location.country_code || !isCountryCode(location.country_code.toUpperCase())) found.locations = "Every location needs a valid two-letter country code";
        if (location.is_headquarters && location.location_type !== "headquarters") found.locations = "A primary headquarters must use the headquarters location type";
      }
    }
    if (step === 4) {
      for (const contact of draft.contacts) {
        if (contact.contact_type === "email" && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(contact.value)) found.contacts = "Enter a valid public business e-mail";
        if (contact.contact_type === "phone" && !/^[0-9+()./ -]{7,30}$/.test(contact.value)) found.contacts = "Enter a valid public business phone";
      }
    }
    if (step === 5) {
      for (const source of draft.sources) {
        if (!source.name.trim() || !source.url.trim() || !source.platform.trim() || !source.accessed_at || !source.information_supported.trim()) {
          found.sources = "Complete the required fields for every source";
        }
        if (!validHttp(source.url)) found.sources = "Source addresses must start with http:// or https://";
      }
    }
    if (step === 6) {
      if (draft.identity_status === "verified" && (!draft.identity_source_key || draft.identity_basis.trim().length < 10)) found.identity = "Verified identity requires a source and a basis of at least 10 characters";
      if (["verified", "partially_verified"].includes(draft.verification_status) && !draft.verification_source_key) found.verification = "This verification status requires a supporting source";
      if (draft.verification_status !== "unverified" && draft.verification_notes.trim().length < 10) found.verification_notes = "Review notes require at least 10 characters";
    }
    setErrors(found);
    if (Object.keys(found).length) setProblem("Fix the highlighted required fields before continuing.");
    else setProblem(null);
    return Object.keys(found).length === 0;
  };

  const checkDuplicates = async (): Promise<boolean> => {
    if (!draft.display_name.trim()) return false;
    const requestVersion = duplicateRequestVersion.current;
    setCheckingDuplicates(true);
    setProblem(null);
    try {
      const result = await adminApi.checkDuplicateCompanies({
        display_name: draft.display_name,
        ...(draft.legal_name ? { legal_name: draft.legal_name } : {}),
        ...(draft.website ? { website: draft.website } : {}),
        ...(draft.registration_number ? { registration_number: draft.registration_number } : {}),
        ...(draft.registration_country_code ? { registration_country_code: draft.registration_country_code.toUpperCase() } : {}),
      });
      if (requestVersion !== duplicateRequestVersion.current) return false;
      setMatches(result.matches);
      setDuplicateAcknowledged(result.matches.length === 0);
      return result.matches.length === 0;
    } catch (error) {
      setProblem(errorMessage(error));
      return false;
    } finally {
      setCheckingDuplicates(false);
    }
  };

  const next = async () => {
    if (!validateStep()) return;
    if (step === 0) {
      if (matches.length > 0 && !duplicateAcknowledged) return;
      if (matches.length === 0 && !(await checkDuplicates())) return;
    }
    setStep((value) => Math.min(value + 1, steps.length - 1));
  };
  const goToStep = async (target: number) => {
    if (target > step && step === 0) {
      if (matches.length > 0 && !duplicateAcknowledged) return;
      if (matches.length === 0 && !(await checkDuplicates())) return;
    }
    setStep(target);
  };

  const saveDraft = async () => {
    if (availableDraft && !savedDraftVersionRef.current) {
      setProblem("Resume or discard the existing saved draft before saving a different draft.");
      return;
    }
    setSavingDraft(true);
    setProblem(null);
    try {
      const saved = await adminApi.saveCompanyDraft(draft, savedDraftVersionRef.current ?? undefined);
      savedDraftVersionRef.current = saved.version;
      setAvailableDraft({ draft, updated_at: saved.updated_at, version: saved.version });
      setDraftMode("resume");
      savedDraftRef.current = JSON.stringify(draft);
      setPublishDraftOnCreate(false);
      toast("Draft saved to PostgreSQL");
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSavingDraft(false);
    }
  };
  const cancel = async () => {
    if (JSON.stringify(draft) !== savedDraftRef.current && !window.confirm("Leave without saving your changes? The saved draft will be kept unchanged.")) return;
    setProblem(null);
    removeLegacyDraft();
    navigate("/admin/companies");
  };
  const resumeSavedDraft = () => {
    if (!availableDraft) return;
    const restored = { ...initialDraft(), ...availableDraft.draft };
    setDraft(restored);
    savedDraftRef.current = JSON.stringify(restored);
    savedDraftVersionRef.current = availableDraft.version;
    setPublishDraftOnCreate(false);
    setDraftMode("resume");
  };
  const startNewEntry = () => {
    const empty = initialDraft();
    setDraft(empty);
    savedDraftRef.current = JSON.stringify(empty);
    savedDraftVersionRef.current = null;
    setPublishDraftOnCreate(false);
    setDraftMode("new");
  };
  const discardSavedDraft = async () => {
    if (!availableDraft || !window.confirm("Permanently discard the saved company draft?")) return;
    setProblem(null);
    try {
      await adminApi.deleteCompanyDraft(availableDraft.version);
      setAvailableDraft(null);
      startNewEntry();
      toast("Saved draft discarded");
    } catch (error) {
      setProblem(errorMessage(error));
    }
  };

  const submit = async () => {
    if (submitting.current) return;
    if (!draft.display_name.trim()) { setStep(0); setProblem("Public company name is required"); return; }
    if (!draft.subcategory_id) { setStep(2); setProblem("Choose a primary subcategory"); return; }
    if (draft.locations.filter((location) => location.is_headquarters).length > 1) { setStep(3); setProblem("Only one location can be the primary headquarters"); return; }
    if (draft.sources.some((source) => !source.name.trim() || !source.url.trim() || !source.platform.trim() || !source.accessed_at || !source.information_supported.trim())) {
      setStep(5); setProblem("Complete the required fields for every source"); return;
    }
    if (draft.identity_status === "verified" && (!draft.identity_source_key || draft.identity_basis.trim().length < 10)) {
      setStep(6); setProblem("Verified identity requires a supporting source and basis"); return;
    }
    if (["verified", "partially_verified"].includes(draft.verification_status) && !draft.verification_source_key) {
      setStep(6); setProblem("Verified or partially verified status requires a supporting source"); return;
    }
    if (!validateStep()) return;
    submitting.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const primary = subcategoryOptions.find((item) => item.id === draft.subcategory_id);
      const classifications = draft.subcategory_id && primary ? [
        { industry_id: primary.industry.id, subcategory_id: primary.id, role: "primary" },
        ...draft.secondary_subcategory_ids.map((subcategoryId) => {
          const item = subcategoryOptions.find((entry) => entry.id === subcategoryId);
          return item ? { industry_id: item.industry.id, subcategory_id: item.id, role: "secondary" } : null;
        }).filter((item): item is { industry_id: string; subcategory_id: string; role: "secondary" } => Boolean(item)),
      ] : undefined;
      const socialProfiles = Object.fromEntries(draft.social_profiles.filter((item) => item.name && item.url).map((item) => [item.name.trim(), item.url.trim()]));
      const profile: Record<string, unknown> = {
        ...(draft.founded_year ? { founded_year: Number(draft.founded_year), founded_year_basis: draft.founded_year_basis || undefined } : {}),
        ...(draft.employee_range ? { employee_range: draft.employee_range, employee_range_basis: draft.employee_range_basis, employee_count_as_stated: draft.employee_count_as_stated } : {}),
        ...(draft.linkedin_url ? { official_linkedin_url: draft.linkedin_url } : {}),
        ...(draft.contact_page_url ? { public_contact_url: draft.contact_page_url } : {}),
        ...(draft.logo_url ? { official_logo_url: draft.logo_url, official_logo_source_url: draft.logo_source_url } : {}),
        ...(draft.limitations ? { limitations: draft.limitations } : {}),
        ...(draft.detailed_description ? { detailed_description: draft.detailed_description } : {}),
        ...(draft.mission_vision ? { mission_vision: draft.mission_vision } : {}),
        ...(draft.main_business_activities ? { main_business_activities: lines(draft.main_business_activities) } : {}),
        ...(draft.target_customers ? { target_customers: lines(draft.target_customers) } : {}),
        ...(draft.specializations ? { specializations: lines(draft.specializations) } : {}),
        ...(draft.ownership_type ? { ownership_type: draft.ownership_type } : {}),
        ...(draft.careers_page_url ? { careers_page_url: draft.careers_page_url } : {}),
        ...(draft.product_website_url ? { product_website_url: draft.product_website_url } : {}),
        ...(Object.keys(socialProfiles).length ? { official_social_profiles: socialProfiles } : {}),
      };
      const payload: Record<string, unknown> = {
        display_name: draft.display_name.trim(),
        ...(draft.legal_name ? { legal_name: draft.legal_name } : {}),
        ...(draft.alternative_names ? { alternative_names: lines(draft.alternative_names) } : {}),
        ...(draft.website ? { website: draft.website } : {}),
        ...(draft.description ? { description: draft.description } : {}),
        ...(draft.registration_number ? { registration_number: draft.registration_number } : {}),
        ...(draft.registration_country_code ? { registration_country_code: draft.registration_country_code.toUpperCase() } : {}),
        ...(draft.parent_company_id ? { parent_company_id: draft.parent_company_id } : {}),
        ...(classifications ? { classifications } : {}),
        ...(Object.keys(profile).length ? { profile } : {}),
        ...(draft.business_types.length ? { business_types: draft.business_types } : {}),
        ...(draft.locations.length ? { locations: draft.locations.map((row) => ({
          ...(row.key ? { key: row.key } : {}),
          location_name: row.location_name || undefined,
          location_type: row.location_type,
          country_code: row.country_code.toUpperCase(),
          locality: row.locality || undefined,
          region: row.region || undefined,
          address_line_1: row.address_line_1 || undefined,
          address_line_2: row.address_line_2 || undefined,
          postal_code: row.postal_code || undefined,
          is_headquarters: row.is_headquarters,
          ...(row.source_key ? { source_key: row.source_key } : {}),
        })) } : {}),
        ...(draft.offerings.length ? {
          offerings: draft.offerings.map((offering) => ({
            name: offering.name,
            offering_type: offering.offering_type,
            ...(offering.description ? { description: offering.description } : {}),
            ...(offering.source_key ? { source_key: offering.source_key } : {}),
          })),
        } : {}),
        ...(draft.contacts.length ? {
          contacts: draft.contacts.map((contact) => ({
            contact_type: contact.contact_type,
            value: contact.value,
            label: contact.label,
            ...(contact.location_key ? { location_key: contact.location_key } : {}),
            ...(contact.source_key ? { source_key: contact.source_key } : {}),
          })),
        } : {}),
        ...(draft.sources.length ? { sources: draft.sources.map((row) => ({
          key: row.key, name: row.name, url: row.url, source_type: row.source_type, platform: row.platform,
          publisher: row.publisher || undefined, published_at: row.published_at || undefined, accessed_at: row.accessed_at,
          source_quality: row.source_quality, information_supported: row.information_supported,
          evidence_notes: row.evidence_notes || undefined,
        })) } : {}),
        ...(draft.identity_status !== "unverified" || draft.identity_basis ? {
          identity: { status: draft.identity_status, basis: draft.identity_basis || "Unverified pending further identity research.", ...(draft.identity_source_key ? { source_key: draft.identity_source_key } : {}) },
        } : {}),
        ...(draft.verification_status !== "unverified" || draft.verification_notes ? {
          verification: { status: draft.verification_status, notes: draft.verification_notes || "Initial company record review.", ...(draft.verification_source_key ? { source_key: draft.verification_source_key } : {}) },
        } : {}),
      };
      if (publishDraftOnCreate && savedDraftVersionRef.current) {
        payload.publish_draft_version = savedDraftVersionRef.current;
      }
      const created = await adminApi.createCompany(payload);
      toast(`${created.display_name} was created`);
      navigate(`/admin/companies/${created.id}`);
    } catch (error) {
      const details = error instanceof ApiError ? error.details.map((detail) => `${detail.path}: ${detail.message}`).join("; ") : "";
      setProblem([errorMessage(error), details].filter(Boolean).join(" — "));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const addLocation = () => set("locations", [...draft.locations, { ...EMPTY_LOCATION, key: `location-${draft.locations.length + 1}` }]);
  const addOffering = () => set("offerings", [...draft.offerings, { name: "", offering_type: "product", description: "", source_key: "" }]);
  const addContact = () => set("contacts", [...draft.contacts, { contact_type: "email", value: "", label: "", location_key: "", source_key: "" }]);
  const addSource = () => set("sources", [...draft.sources, { ...EMPTY_SOURCE, key: `source-${draft.sources.length + 1}` }]);

  const reviewItem = (label: string, value: unknown) => (
    <div className="review-item"><strong>{label}</strong><span>{Array.isArray(value) ? (value as string[]).join(", ") || "None" : String(value ?? "").trim() || "Not provided"}</span></div>
  );

  if (draftMode === "choose" && availableDraft) {
    return (
      <>
        <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/admin/companies">Manage companies</Link><span aria-hidden="true">/</span><span>Add a company</span></nav>
        <PageHeading title="Add a company">A saved draft is available. Choose whether to resume it or start an independent company entry.</PageHeading>
        {problem && <div className="notice notice-error" role="alert">{problem}</div>}
        <section className="card">
          <h2>Saved company draft</h2>
          <p>Saved on {availableDraft.updated_at}. The draft will remain unchanged unless you explicitly discard or publish it.</p>
          <div className="button-row">
            <button type="button" className="button button-primary" onClick={resumeSavedDraft}>Resume saved draft</button>
            <button type="button" className="button button-secondary" onClick={startNewEntry}>Start a new company and keep this draft</button>
            <button type="button" className="button button-secondary" onClick={() => void discardSavedDraft()}>Discard saved draft</button>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/admin/companies">Manage companies</Link><span aria-hidden="true">/</span><span>Add a company</span></nav>
      <PageHeading title="Add a company">Enter a genuine company with source-backed information. The record starts as unverified unless evidence-backed controls establish otherwise.</PageHeading>
      {draftMode === "resume" && availableDraft && savedDraftVersionRef.current && (
        <p className="draft-save-status" role="status">
          {savingDraft ? "Saving draft…" : `Draft saved to PostgreSQL on ${new Date(availableDraft.updated_at).toLocaleString()}.`}
        </p>
      )}
      <nav className="company-entry-steps" aria-label="Company entry steps">
        {steps.map((label, index) => (
          <button type="button" key={label} aria-current={index === step ? "step" : undefined} disabled={checkingDuplicates} onClick={() => void goToStep(index)}>{index + 1}. {label}</button>
        ))}
      </nav>
      {problem && <div className="notice notice-error" role="alert">{problem}</div>}
      {draftMode === "new" && availableDraft && (
        <div className="notice" role="status">
          <span>The saved draft is being kept unchanged. Resume or discard it before saving a different draft.</span>
          <button type="button" className="button button-secondary" onClick={resumeSavedDraft}>Resume saved draft</button>
        </div>
      )}
      <section className="card company-entry-card">
        {step === 0 && (
          <div>
            <h2>Basic company information</h2>
            <div className="form-grid">
              <Field label="Public company name" required error={errors.display_name}><input aria-label="Public company name" value={draft.display_name} onChange={(event) => set("display_name", event.target.value)} maxLength={200} /></Field>
              <Field label="Legal company name"><input value={draft.legal_name} onChange={(event) => set("legal_name", event.target.value)} maxLength={300} /></Field>
              <Field label="Alternative names"><textarea value={draft.alternative_names} onChange={(event) => set("alternative_names", event.target.value)} rows={3} placeholder="One name per line" /></Field>
              <Field label="Official website" error={errors.website}><input type="url" value={draft.website} onChange={(event) => set("website", event.target.value)} placeholder="https://" /></Field>
              <Field label="Company logo URL" error={errors.logo_url}><input type="url" value={draft.logo_url} onChange={(event) => set("logo_url", event.target.value)} placeholder="https://" /></Field>
              <Field label="Logo source page" error={errors.logo_source_url}><input type="url" value={draft.logo_source_url} onChange={(event) => set("logo_source_url", event.target.value)} placeholder="https://" /></Field>
              <Field label="Registration number"><input value={draft.registration_number} onChange={(event) => set("registration_number", event.target.value)} maxLength={100} /></Field>
              <Field label="Registration country" error={errors.registration_country_code}><input value={draft.registration_country_code} onChange={(event) => set("registration_country_code", event.target.value.toUpperCase())} maxLength={2} placeholder="GB" /></Field>
              <Field label="Parent company UUID" error={errors.parent_company_id}><input value={draft.parent_company_id} onChange={(event) => set("parent_company_id", event.target.value)} placeholder="Existing company UUID" /></Field>
              {matches.length > 0 && !duplicateAcknowledged && (
                <div className="duplicate-list field-wide" role="region" aria-label="Possible duplicate companies">
                  <strong>Possible duplicate companies</strong>
                  {matches.map((match) => (
                    <div key={match.id}>
                      <Link to={`/admin/companies/${match.id}`}>{match.display_name}</Link>
                      {match.archived && <span className="tag">Archived</span>}
                      <span>Matched: {match.matched_fields.join(", ")}</span>
                      {match.archived && <p>This archived record can be inspected and restored. Restore it rather than creating a duplicate if it is the same company.</p>}
                    </div>
                  ))}
                  <button type="button" className="button button-secondary" disabled={checkingDuplicates} onClick={() => setDuplicateAcknowledged(true)}>Continue as a separate company</button>
                </div>
              )}
            </div>
          </div>
        )}
        {step === 1 && (
          <div>
            <h2>Company overview and details</h2>
            <div className="form-grid">
              <Field label="Short description"><textarea value={draft.description} onChange={(event) => set("description", event.target.value)} rows={3} maxLength={5000} /></Field>
              <Field label="Detailed description"><textarea value={draft.detailed_description} onChange={(event) => set("detailed_description", event.target.value)} rows={5} /></Field>
              <Field label="Mission or vision"><textarea value={draft.mission_vision} onChange={(event) => set("mission_vision", event.target.value)} rows={4} /></Field>
              <Field label="Main business activities"><textarea value={draft.main_business_activities} onChange={(event) => set("main_business_activities", event.target.value)} rows={4} placeholder="One activity per line" /></Field>
              <Field label="Target customers"><textarea value={draft.target_customers} onChange={(event) => set("target_customers", event.target.value)} rows={3} placeholder="One audience per line" /></Field>
              <Field label="Specializations"><textarea value={draft.specializations} onChange={(event) => set("specializations", event.target.value)} rows={3} placeholder="One specialization per line" /></Field>
              <Field label="Founded year" error={errors.founded_year}><input type="number" min={1000} max={new Date().getUTCFullYear()} value={draft.founded_year} onChange={(event) => set("founded_year", event.target.value)} /></Field>
              <Field label="Basis for founded year" error={errors.founded_year_basis}><input value={draft.founded_year_basis} onChange={(event) => set("founded_year_basis", event.target.value)} placeholder="Official disclosure: About page" /></Field>
              <Field label="Employee range"><select value={draft.employee_range} onChange={(event) => set("employee_range", event.target.value)}><option value="">None</option>{options.employee_ranges.map((item) => <option key={item.value} value={item.value}>{item.value}</option>)}</select></Field>
              <Field label="Employee range basis" error={errors.employee_range_basis}><input value={draft.employee_range_basis} onChange={(event) => set("employee_range_basis", event.target.value)} /></Field>
              <Field label="Headcount as stated"><input value={draft.employee_count_as_stated} onChange={(event) => set("employee_count_as_stated", event.target.value)} /></Field>
              <Field label="Ownership or organization type"><input value={draft.ownership_type} onChange={(event) => set("ownership_type", event.target.value)} placeholder="Public company, partnership, cooperative…" /></Field>
              <Field label="LinkedIn company page" error={errors.linkedin_url}><input type="url" value={draft.linkedin_url} onChange={(event) => set("linkedin_url", event.target.value)} placeholder="https://www.linkedin.com/company/name" /></Field>
              <Field label="Careers page" error={errors.careers_page_url}><input type="url" value={draft.careers_page_url} onChange={(event) => set("careers_page_url", event.target.value)} placeholder="https://" /></Field>
              <Field label="Product website" error={errors.product_website_url}><input type="url" value={draft.product_website_url} onChange={(event) => set("product_website_url", event.target.value)} placeholder="https://" /></Field>
              <Field label="Contact page" error={errors.contact_page_url}><input type="url" value={draft.contact_page_url} onChange={(event) => set("contact_page_url", event.target.value)} placeholder="https://" /></Field>
              <Field label="Research limitations"><textarea value={draft.limitations} onChange={(event) => set("limitations", event.target.value)} rows={3} /></Field>
              <div className="field field-wide">
                <label>Other official social profiles</label>
                {draft.social_profiles.map((social, index) => (
                  <div className="repeat-row" key={index}>
                    <input id={`social-platform-${index}`} name={`social_platform_${index}`} aria-label={`Social platform ${index + 1}`} value={social.name} onChange={(event) => set("social_profiles", draft.social_profiles.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))} placeholder="Platform" />
                    <input id={`social-url-${index}`} name={`social_url_${index}`} aria-label={`Social URL ${index + 1}`} type="url" value={social.url} onChange={(event) => set("social_profiles", draft.social_profiles.map((row, rowIndex) => rowIndex === index ? { ...row, url: event.target.value } : row))} placeholder="https://" />
                    <button type="button" className="icon-button" aria-label={`Remove social profile ${index + 1}`} onClick={() => set("social_profiles", draft.social_profiles.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={16} /></button>
                  </div>
                ))}
                <button type="button" className="button button-secondary" onClick={() => set("social_profiles", [...draft.social_profiles, { name: "", url: "" }])}><Plus size={15} /> Add social profile</button>
              </div>
            </div>
          </div>
        )}
        {step === 2 && (
          <div>
            <h2>Industry classification</h2>
            <div className="form-grid">
              <Field label="Primary industry and subcategory" required error={errors.subcategory_id}>
                <select aria-label="Primary industry and subcategory" value={draft.subcategory_id} onChange={(event) => set("subcategory_id", event.target.value)}>
                  <option value="">Choose…</option>
                  {industries.map((industry) => <optgroup key={industry.id} label={industry.name}>{industry.subcategories.map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>)}</optgroup>)}
                </select>
              </Field>
              <fieldset className="field field-wide"><legend>Secondary subcategories</legend><div className="check-grid">{subcategoryOptions.map((item) => <label className="check" key={item.id}><input id={`secondary-subcategory-${item.id}`} name="secondary_subcategory_ids" type="checkbox" checked={draft.secondary_subcategory_ids.includes(item.id)} disabled={item.id === draft.subcategory_id} onChange={(event) => set("secondary_subcategory_ids", event.target.checked ? [...draft.secondary_subcategory_ids, item.id] : draft.secondary_subcategory_ids.filter((id) => id !== item.id))} /> {item.industry.name} / {item.name}</label>)}</div></fieldset>
              <fieldset className="field field-wide"><legend>Business types</legend><div className="check-grid">{options.business_types.map((item) => <label className="check" key={item.value}><input id={`business-type-${item.value.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`} name="business_types" type="checkbox" checked={draft.business_types.includes(item.value)} onChange={(event) => set("business_types", event.target.checked ? [...draft.business_types, item.value] : draft.business_types.filter((value) => value !== item.value))} /> {item.value}</label>)}</div></fieldset>
            </div>
          </div>
        )}
        {step === 3 && (
          <div>
            <h2>Locations</h2>
            {errors.locations && <div className="notice notice-error">{errors.locations}</div>}
            {draft.locations.map((location, index) => (
              <div className="repeat-card" key={location.key}>
                <div className="repeat-card-header"><strong>Location {index + 1}</strong><button type="button" className="icon-button" aria-label={`Remove location ${index + 1}`} onClick={() => set("locations", draft.locations.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={16} /></button></div>
                <div className="form-grid">
                  <Field label="Location name"><input value={location.location_name} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, location_name: event.target.value } : row))} /></Field>
                  <Field label="Location type"><select value={location.location_type} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, location_type: event.target.value as LocationRow["location_type"] } : row))}><option value="headquarters">Headquarters</option><option value="regional_headquarters">Regional headquarters</option><option value="operating_office">Operating office</option><option value="registered_office">Registered office</option><option value="other">Other</option></select></Field>
                  <Field label="Country" required><input value={location.country_code} maxLength={2} placeholder="GB" onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, country_code: event.target.value.toUpperCase() } : row))} /></Field>
                  <Field label="City"><input value={location.locality} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, locality: event.target.value } : row))} /></Field>
                  <Field label="Region or state"><input value={location.region} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, region: event.target.value } : row))} /></Field>
                  <Field label="Address line 1"><input value={location.address_line_1} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, address_line_1: event.target.value } : row))} /></Field>
                  <Field label="Address line 2"><input value={location.address_line_2} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, address_line_2: event.target.value } : row))} /></Field>
                  <Field label="Postal code"><input value={location.postal_code} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, postal_code: event.target.value } : row))} /></Field>
                  <Field label="Supporting source"><select value={location.source_key} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, source_key: event.target.value } : row))}><option value="">None</option>{draft.sources.map((source) => <option key={source.key} value={source.key}>{source.name || source.key}</option>)}</select></Field>
                  <label className="check field-wide"><input id={`location-primary-${location.key}`} name={`location_primary_${location.key}`} type="checkbox" checked={location.is_headquarters} onChange={(event) => set("locations", draft.locations.map((row, rowIndex) => rowIndex === index ? { ...row, is_headquarters: event.target.checked, location_type: event.target.checked ? "headquarters" : row.location_type } : row))} /> Primary headquarters</label>
                </div>
              </div>
            ))}
            <button type="button" className="button button-secondary" onClick={addLocation}><Plus size={15} /> Add location</button>
          </div>
        )}
        {step === 4 && (
          <div>
            <h2>Offerings and public contacts</h2>
            <h3>Products and services</h3>
            {draft.offerings.map((offering, index) => (
              <div className="repeat-card" key={index}>
                <div className="repeat-card-header"><strong>Offering {index + 1}</strong><button type="button" className="icon-button" aria-label={`Remove offering ${index + 1}`} onClick={() => set("offerings", draft.offerings.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={16} /></button></div>
                <div className="form-grid">
                  <Field label="Name" required><input value={offering.name} onChange={(event) => set("offerings", draft.offerings.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))} /></Field>
                  <Field label="Type"><select value={offering.offering_type} onChange={(event) => set("offerings", draft.offerings.map((row, rowIndex) => rowIndex === index ? { ...row, offering_type: event.target.value as "product" | "service" } : row))}><option value="product">Product</option><option value="service">Service</option></select></Field>
                  <Field label="Description"><textarea value={offering.description} onChange={(event) => set("offerings", draft.offerings.map((row, rowIndex) => rowIndex === index ? { ...row, description: event.target.value } : row))} rows={3} /></Field>
                  <Field label="Supporting source"><select value={offering.source_key} onChange={(event) => set("offerings", draft.offerings.map((row, rowIndex) => rowIndex === index ? { ...row, source_key: event.target.value } : row))}><option value="">None</option>{draft.sources.map((source) => <option key={source.key} value={source.key}>{source.name || source.key}</option>)}</select></Field>
                </div>
              </div>
            ))}
            <button type="button" className="button button-secondary" onClick={addOffering}><Plus size={15} /> Add offering</button>
            <h3 className="section-break">Public business contacts</h3>
            {draft.contacts.map((contact, index) => (
              <div className="repeat-card" key={index}>
                <div className="repeat-card-header"><strong>Contact {index + 1}</strong><button type="button" className="icon-button" aria-label={`Remove contact ${index + 1}`} onClick={() => set("contacts", draft.contacts.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={16} /></button></div>
                <div className="form-grid">
                  <Field label="Contact type"><select value={contact.contact_type} onChange={(event) => set("contacts", draft.contacts.map((row, rowIndex) => rowIndex === index ? { ...row, contact_type: event.target.value as "email" | "phone" } : row))}><option value="email">E-mail</option><option value="phone">Phone</option></select></Field>
                  <Field label="Value" required><input value={contact.value} onChange={(event) => set("contacts", draft.contacts.map((row, rowIndex) => rowIndex === index ? { ...row, value: event.target.value } : row))} /></Field>
                  <Field label="Label" required><input value={contact.label} onChange={(event) => set("contacts", draft.contacts.map((row, rowIndex) => rowIndex === index ? { ...row, label: event.target.value } : row))} /></Field>
                  <Field label="Location"><select value={contact.location_key} onChange={(event) => set("contacts", draft.contacts.map((row, rowIndex) => rowIndex === index ? { ...row, location_key: event.target.value } : row))}><option value="">None</option>{draft.locations.map((location) => <option key={location.key} value={location.key}>{location.location_name || location.locality || location.key}</option>)}</select></Field>
                  <Field label="Supporting source"><select value={contact.source_key} onChange={(event) => set("contacts", draft.contacts.map((row, rowIndex) => rowIndex === index ? { ...row, source_key: event.target.value } : row))}><option value="">None</option>{draft.sources.map((source) => <option key={source.key} value={source.key}>{source.name || source.key}</option>)}</select></Field>
                </div>
              </div>
            ))}
            <button type="button" className="button button-secondary" onClick={addContact}><Plus size={15} /> Add contact</button>
            {errors.contacts && <div className="notice notice-error">{errors.contacts}</div>}
          </div>
        )}
        {step === 5 && (
          <div>
            <h2>Research sources and evidence</h2>
            {draft.sources.map((source, index) => (
              <div className="repeat-card" key={source.key}>
                <div className="repeat-card-header"><strong>Source {index + 1}</strong><button type="button" className="icon-button" aria-label={`Remove source ${index + 1}`} onClick={() => set("sources", draft.sources.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={16} /></button></div>
                <div className="form-grid">
                  <Field label="Source name" required><input value={source.name} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))} /></Field>
                  <Field label="Source URL" required><input type="url" value={source.url} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, url: event.target.value } : row))} placeholder="https://" /></Field>
                  <Field label="Source type" required><select value={source.source_type} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, source_type: event.target.value as SourceRow["source_type"] } : row))}><option value="company_website">Company website</option><option value="registry">Registry</option><option value="filing">Filing</option><option value="news">News</option><option value="other">Other</option></select></Field>
                  <Field label="Platform" required><input value={source.platform} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, platform: event.target.value } : row))} /></Field>
                  <Field label="Publisher"><input value={source.publisher} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, publisher: event.target.value } : row))} /></Field>
                  <Field label="Source quality" required><select value={source.source_quality} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, source_quality: event.target.value as SourceRow["source_quality"] } : row))}><option value="high">High</option><option value="medium">Medium</option><option value="limited">Limited</option></select></Field>
                  <Field label="Access date" required><input type="date" value={source.accessed_at} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, accessed_at: event.target.value } : row))} /></Field>
                  <Field label="Published date"><input type="date" value={source.published_at} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, published_at: event.target.value } : row))} /></Field>
                  <Field label="Information supported" required><textarea value={source.information_supported} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, information_supported: event.target.value } : row))} rows={3} /></Field>
                  <Field label="Evidence notes"><textarea value={source.evidence_notes} onChange={(event) => set("sources", draft.sources.map((row, rowIndex) => rowIndex === index ? { ...row, evidence_notes: event.target.value } : row))} rows={3} /></Field>
                </div>
              </div>
            ))}
            <button type="button" className="button button-secondary" onClick={addSource}><Plus size={15} /> Add source</button>
            {errors.sources && <div className="notice notice-error">{errors.sources}</div>}
          </div>
        )}
        {step === 6 && (
          <div>
            <h2>Identity and verification</h2>
            <div className="form-grid">
              <Field label="Identity status"><select value={draft.identity_status} onChange={(event) => set("identity_status", event.target.value as Draft["identity_status"])}><option value="unverified">Unverified</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></Field>
              <Field label="Identity source"><select value={draft.identity_source_key} onChange={(event) => set("identity_source_key", event.target.value)}><option value="">None</option>{draft.sources.map((source) => <option key={source.key} value={source.key}>{source.name || source.key}</option>)}</select></Field>
              <Field label="Identity basis" error={errors.identity}><textarea value={draft.identity_basis} onChange={(event) => set("identity_basis", event.target.value)} rows={3} placeholder="Official disclosure and registry evidence identify this entity." /></Field>
              <Field label="Verification status"><select value={draft.verification_status} onChange={(event) => set("verification_status", event.target.value as Draft["verification_status"])}><option value="unverified">Unverified</option><option value="pending">Pending</option><option value="partially_verified">Partially verified</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></Field>
              <Field label="Verification source" error={errors.verification}><select value={draft.verification_source_key} onChange={(event) => set("verification_source_key", event.target.value)}><option value="">None</option>{draft.sources.map((source) => <option key={source.key} value={source.key}>{source.name || source.key}</option>)}</select></Field>
              <Field label="Verification notes" error={errors.verification_notes}><textarea value={draft.verification_notes} onChange={(event) => set("verification_notes", event.target.value)} rows={4} /></Field>
            </div>
          </div>
        )}
        {step === 7 && (
          <div>
            <h2>Review and create</h2>
            {draftMode === "resume" && savedDraftVersionRef.current && (
              <label className="field-checkbox">
                <input
                  type="checkbox"
                  checked={publishDraftOnCreate}
                  onChange={(event) => setPublishDraftOnCreate(event.target.checked)}
                />
                Publish this saved draft and remove it only after successful creation
              </label>
            )}
            <div className="review-grid">
              {reviewItem("Company", draft.display_name)}
              {reviewItem("Legal name", draft.legal_name)}
              {reviewItem("Alternative names", lines(draft.alternative_names))}
              {reviewItem("Website", draft.website)}
              {reviewItem("Primary subcategory", subcategoryOptions.find((item) => item.id === draft.subcategory_id)?.name)}
              {reviewItem("Business types", draft.business_types)}
              {reviewItem("Locations", draft.locations.map((location) => `${location.location_name || location.location_type}, ${location.locality || location.country_code}`))}
              {reviewItem("Offerings", draft.offerings.map((offering) => offering.name))}
              {reviewItem("Contacts", draft.contacts.map((contact) => contact.value))}
              {reviewItem("Sources", draft.sources.map((source) => source.name))}
              {reviewItem("Identity", draft.identity_status)}
              {reviewItem("Verification", draft.verification_status)}
            </div>
          </div>
        )}
        <div className="button-row company-entry-actions">
          {step > 0 && <button type="button" className="button button-secondary" disabled={busy} onClick={() => setStep((value) => value - 1)}>Back</button>}
          {step < steps.length - 1 ? <button type="button" className="button button-primary" disabled={checkingDuplicates} onClick={() => void next()}>{checkingDuplicates ? "Checking duplicates…" : "Continue"}</button> : <button type="button" className="button button-primary" disabled={busy} onClick={() => void submit()}>{busy ? "Creating…" : "Create company"}</button>}
          <button type="button" className="button button-secondary" disabled={busy || savingDraft || Boolean(availableDraft && !savedDraftVersionRef.current)} onClick={() => void saveDraft()}>{savingDraft ? "Saving…" : "Save draft"}</button>
          <button type="button" className="button button-secondary" disabled={busy || savingDraft} onClick={() => void cancel()}>Cancel</button>
        </div>
      </section>
    </>
  );
}

function Field({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: ReactNode }) {
  const id = useId();
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<{ id?: string; name?: string; "aria-invalid"?: boolean }>, { id, name: id, "aria-invalid": error ? true : undefined })
    : children;
  return <div className="field"><label htmlFor={id}>{label}{required && <span className="required"> (required)</span>}</label>{control}{error && <span className="field-error">{error}</span>}</div>;
}
