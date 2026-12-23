import { ArrowLeft, ArrowRight, BadgeCheck, BookOpenCheck, Compass, Search } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { completeOnboarding } from "../auth/onboarding";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const steps = [
  { title: "Welcome to Project Atlas", icon: Compass, content: "Your workspace connects company discovery with source material and verification history. Use the directory to explore records; use administration tools to maintain company data." },
  { title: "Your administrator account", icon: BadgeCheck, content: "Your name and work e-mail are managed by the system operator. Profile editing, password changes, self-registration and email verification are not available in the current account service." },
  { title: "A quick tour", icon: BookOpenCheck, content: "Company Discovery searches and filters the directory. Industry Explorer browses the taxonomy. Company profiles show supported facts, linked sources, field evidence and review history. Admin tools manage company records." },
];

export function OnboardingPage() {
  useDocumentTitle("Workspace introduction");
  const { session } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const current = steps[step]!;
  const Icon = current.icon;
  const finish = () => {
    if (session) completeOnboarding(session.admin.id);
    navigate("/dashboard", { replace: true });
  };
  return (
    <section className="onboarding-wrap">
      <div className="onboarding-card card">
        <div className="onboarding-progress" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((item, index) => <span key={item.title} className={index <= step ? "onboarding-progress-active" : ""} />)}
        </div>
        <div className="onboarding-icon"><Icon size={24} /></div>
        <p className="eyebrow">Workspace introduction · {step + 1} of {steps.length}</p>
        <h1>{current.title}</h1>
        <p>{current.content}</p>
        {step === 1 && session && (
          <dl className="account-summary">
            <div><dt>Name</dt><dd>{session.admin.display_name}</dd></div>
            <div><dt>E-mail</dt><dd>{session.admin.email}</dd></div>
            <div><dt>Access</dt><dd>Administrator (operator-provisioned)</dd></div>
          </dl>
        )}
        {step === 2 && <div className="onboarding-links"><Link to="/companies"><Search size={16} /> Company discovery</Link><Link to="/industries"><Compass size={16} /> Industry explorer</Link></div>}
        <div className="onboarding-actions">
          <button type="button" className="button button-secondary" onClick={() => step === 0 ? finish() : setStep((value) => value - 1)}>
            {step === 0 ? "Skip introduction" : <><ArrowLeft size={15} /> Back</>}
          </button>
          <button type="button" className="button button-primary" onClick={() => step === steps.length - 1 ? finish() : setStep((value) => value + 1)}>
            {step === steps.length - 1 ? "Finish" : <>Continue <ArrowRight size={15} /></>}
          </button>
        </div>
      </div>
    </section>
  );
}
