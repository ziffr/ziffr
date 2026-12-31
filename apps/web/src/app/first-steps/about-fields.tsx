// The questions of the About you chapter (spec 0151; GLOSSARY: First Steps, Business Function, Organisation, Workspace
// Profile), shared by the Owner's and the invited person's first screens.
import { INDUSTRY_LABEL } from "@ziffr/core/workspace-profile";
import { INDUSTRIES } from "@ziffr/pack/audience";
import { BUSINESS_FUNCTION_LABELS, BUSINESS_FUNCTIONS } from "@ziffr/pack/business-functions";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

function Text({ id, label, value, onChange, autoComplete, maxLength }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; maxLength: number }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <Input id={id} value={value} maxLength={maxLength} autoComplete={autoComplete} className="h-11 md:h-9" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Pick({ id, label, value, options, labels, onChange }: { id: string; label: string; value: string; options: readonly string[]; labels: Record<string, string>; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-full md:h-9">
        <option value="">Skip</option>
        {options.map((o) => <option key={o} value={o}>{labels[o]}</option>)}
      </NativeSelect>
    </div>
  );
}

/** The name field, and the others where the screen may ask them: a question left out is one the core would refuse. */
export function AboutFields({ name, onName, area, company, industry }: {
  name: string;
  /** Left out where the name screen has asked it already. */
  onName?: (v: string) => void;
  area?: { value: string; onChange: (v: string) => void };
  company?: { value: string; onChange: (v: string) => void };
  industry?: { value: string; onChange: (v: string) => void };
}) {
  return (
    <div className="space-y-4">
      {onName && <Text id="fs-person" label="Your name" value={name} maxLength={80} autoComplete="name" onChange={onName} />}
      {area && <Pick id="fs-about-area" label="What do you do?" value={area.value} options={BUSINESS_FUNCTIONS} labels={BUSINESS_FUNCTION_LABELS} onChange={area.onChange} />}
      {company && <Text id="fs-company" label="Company" value={company.value} maxLength={80} autoComplete="organization" onChange={company.onChange} />}
      {industry && <Pick id="fs-about-industry" label="Industry" value={industry.value} options={INDUSTRIES} labels={INDUSTRY_LABEL} onChange={industry.onChange} />}
    </div>
  );
}
