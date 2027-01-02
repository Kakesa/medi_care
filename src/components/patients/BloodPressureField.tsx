import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateBloodPressure } from "@/lib/bloodPressure";

interface BloodPressureFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Valeur déjà enregistrée, conservée telle quelle tant qu'elle n'est pas modifiée. */
  savedValue?: string;
}

export function BloodPressureField({ id, value, onChange, savedValue }: BloodPressureFieldProps) {
  const [touched, setTouched] = useState(false);
  const error = touched && value !== savedValue ? validateBloodPressure(value) : null;

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Tension artérielle (mmHg)</Label>
      <div className="relative">
        <Input
          id={id}
          type="text"
          autoComplete="off"
          maxLength={12}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => setTouched(true)}
          placeholder="Systolique/diastolique"
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help`}
          className={`pr-16 ${error ? "border-destructive" : ""}`}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-medium text-muted-foreground">
          mmHg
        </span>
      </div>
      <p id={`${id}-help`} className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}>
        {error || "Facultatif. Format systolique/diastolique, par exemple 120/80."}
      </p>
    </div>
  );
}
