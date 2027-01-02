export function normalizeBloodPressure(value: string) {
  return value.replace(/\s/g, "");
}

/** Retourne un message d'erreur, ou null si la saisie est valide ou vide. */
export function validateBloodPressure(value: string): string | null {
  const normalized = normalizeBloodPressure(value);
  if (!normalized) return null;
  if (!/^\d{2,3}\/\d{2,3}$/.test(normalized)) {
    return "Indiquez la tension en mmHg au format systolique/diastolique (ex. 120/80).";
  }
  const [systolic, diastolic] = normalized.split("/").map(Number);
  if (systolic < 50 || systolic > 260) return "La pression systolique doit être entre 50 et 260 mmHg.";
  if (diastolic < 30 || diastolic > 180) return "La pression diastolique doit être entre 30 et 180 mmHg.";
  if (systolic <= diastolic) return "La pression systolique doit être supérieure à la pression diastolique.";
  return null;
}
