import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Link } from "react-router-dom";
import { PatientSelect } from "@/components/patients/PatientSelect";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CONSULTATION_REQUEST_TYPES } from "@/lib/consultationRequestTypes";
import type { AppointmentType, Patient, Personnel } from "@/types";
import { cn } from "@/lib/utils";

export const STAFF_TIME_SLOTS = ["08:00", "09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00", "18:00"];

type FieldName =
  | "patientId"
  | "doctorId"
  | "date"
  | "time"
  | "duration"
  | "type"
  | "consultationType"
  | "priority"
  | "notes";

interface StaffSchedulingFieldsProps {
  mode: "appointment" | "consultation-request";
  value: {
    patientId: string;
    doctorId: string;
    date: string;
    time: string;
    duration: string;
    notes: string;
    type?: string;
    consultationType?: string;
    priority?: string;
  };
  patients: Patient[];
  doctors: Personnel[];
  onChange: (field: FieldName, value: string) => void;
  onPatientSearch?: (query: string) => void;
  disabled?: boolean;
}

function patientAge(dateOfBirth: string) {
  if (!dateOfBirth) return undefined;
  const birth = new Date(`${dateOfBirth.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return undefined;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age -= 1;
  return age >= 0 ? age : undefined;
}

export function StaffSchedulingFields({
  mode,
  value,
  patients,
  doctors,
  onChange,
  onPatientSearch,
  disabled = false,
}: StaffSchedulingFieldsProps) {
  const [doctorSearchOpen, setDoctorSearchOpen] = useState(false);
  const [typeSearchOpen, setTypeSearchOpen] = useState(false);
  const selectedPatient = patients.find((patient) => patient.id === value.patientId);
  const selectedDoctor = doctors.find((doctor) => doctor.id === value.doctorId);
  const appointmentType = (value.type || "consultation") as AppointmentType;

  return (
    <>
      <div className="space-y-2">
        <Label>Patient *</Label>
        <PatientSelect
          patients={patients}
          value={value.patientId}
          onValueChange={(patientId) => onChange("patientId", patientId)}
          onSearchChange={onPatientSearch}
          disabled={disabled}
        />
        {mode === "consultation-request" && (
          <>
            <p className="text-xs text-muted-foreground">
              Patient absent ? <Link className="font-medium text-primary underline-offset-4 hover:underline" to="/dashboard/patients">Créer un dossier patient</Link>
            </p>
            {selectedPatient && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p className="font-medium">{selectedPatient.firstName} {selectedPatient.lastName}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>Dossier {selectedPatient.id.slice(-8).toUpperCase()}</span>
                  {selectedPatient.gender && <span>{selectedPatient.gender === "F" ? "Féminin" : "Masculin"}</span>}
                  {selectedPatient.dateOfBirth && (
                    <span>
                      Né(e) le {new Date(`${selectedPatient.dateOfBirth.slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR")}
                      {patientAge(selectedPatient.dateOfBirth) !== undefined ? ` · ${patientAge(selectedPatient.dateOfBirth)} ans` : ""}
                    </span>
                  )}
                  {selectedPatient.phone && <span>{selectedPatient.phone}</span>}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="space-y-2">
        <Label>{mode === "consultation-request" ? "Médecin responsable *" : "Médecin"}</Label>
        {mode === "appointment" ? (
          <Select value={value.doctorId} onValueChange={(doctorId) => onChange("doctorId", doctorId)} disabled={disabled}>
            <SelectTrigger><SelectValue placeholder="Sélectionner un médecin" /></SelectTrigger>
            <SelectContent>
              {doctors.map((doctor) => (
                <SelectItem key={doctor.id} value={doctor.id}>Dr. {doctor.firstName} {doctor.lastName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Popover open={doctorSearchOpen} onOpenChange={setDoctorSearchOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={doctorSearchOpen}
                disabled={disabled}
                className={cn("h-11 w-full justify-between px-3 font-normal", !selectedDoctor && "text-muted-foreground")}
              >
                <span className="truncate">
                  {selectedDoctor ? `Dr. ${selectedDoctor.firstName} ${selectedDoctor.lastName}` : "Rechercher un médecin"}
                </span>
                <ChevronsUpDown className="h-4 w-4 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <Command>
                <CommandInput placeholder="Rechercher un médecin" />
                <CommandList>
                  <CommandEmpty>Aucun médecin disponible.</CommandEmpty>
                  <CommandGroup>
                    {doctors.map((doctor) => {
                      const name = `Dr. ${doctor.firstName} ${doctor.lastName}`;
                      return (
                        <CommandItem
                          key={doctor.id}
                          value={`${name} ${doctor.speciality || ""} ${doctor.department}`}
                          onSelect={() => {
                            onChange("doctorId", doctor.id);
                            setDoctorSearchOpen(false);
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <span className="block truncate">{name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {[doctor.speciality, doctor.department].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                          <Check className={cn("ml-2 h-4 w-4", value.doctorId === doctor.id ? "opacity-100" : "opacity-0")} />
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        )}
      </div>

      {mode === "consultation-request" && (
        <div className="space-y-2">
          <Label>Service ou département</Label>
          <Input value={selectedDoctor?.department || ""} placeholder="Déterminé par le médecin choisi" readOnly />
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Date *</Label>
          <Input type="date" value={value.date} onChange={(event) => onChange("date", event.target.value)} disabled={disabled} />
        </div>
        <div className="space-y-2">
          <Label>Heure *</Label>
          <Select value={value.time} onValueChange={(time) => onChange("time", time)} disabled={disabled}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {STAFF_TIME_SLOTS.map((slot) => <SelectItem key={slot} value={slot}>{slot}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className={mode === "appointment" ? "grid grid-cols-2 gap-4" : "space-y-2"}>
        {mode === "appointment" && (
          <div className="space-y-2">
            <Label>Durée (min) *</Label>
            <Input
              type="number"
              min={5}
              max={480}
              value={value.duration}
              onChange={(event) => onChange("duration", event.target.value)}
              disabled={disabled}
            />
          </div>
        )}
        <div className="space-y-2">
          <Label>{mode === "consultation-request" ? "Type de consultation *" : "Type"}</Label>
          {mode === "appointment" ? (
            <Select value={appointmentType} onValueChange={(type) => onChange("type", type)} disabled={disabled}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="consultation">Consultation</SelectItem>
                <SelectItem value="followup">Suivi</SelectItem>
                <SelectItem value="exam">Examen</SelectItem>
                <SelectItem value="emergency">Urgence</SelectItem>
              </SelectContent>
            </Select>
          ) : (
            <Popover open={typeSearchOpen} onOpenChange={setTypeSearchOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={typeSearchOpen}
                  disabled={disabled}
                  className={cn("h-10 w-full justify-between px-3 font-normal", !value.consultationType && "text-muted-foreground")}
                >
                  <span className="truncate">{value.consultationType || "Sélectionner un type"}</span>
                  <ChevronsUpDown className="h-4 w-4 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Rechercher un type" />
                  <CommandList>
                    <CommandEmpty>Aucun type trouvé.</CommandEmpty>
                    <CommandGroup>
                      {CONSULTATION_REQUEST_TYPES.map((type) => (
                        <CommandItem
                          key={type}
                          value={type}
                          onSelect={() => {
                            onChange("consultationType", type);
                            setTypeSearchOpen(false);
                          }}
                        >
                          <span>{type}</span>
                          <Check className={cn("ml-auto h-4 w-4", value.consultationType === type ? "opacity-100" : "opacity-0")} />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>

      {mode === "consultation-request" && (
        <div className="space-y-2">
          <Label>Priorité</Label>
          <Select value={value.priority || "medium"} onValueChange={(priority) => onChange("priority", priority)} disabled={disabled}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="low">Faible</SelectItem>
              <SelectItem value="medium">Moyenne</SelectItem>
              <SelectItem value="high">Élevée</SelectItem>
              <SelectItem value="urgent">Urgente</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-2">
        <Label>Notes</Label>
        <Textarea
          value={value.notes}
          placeholder={mode === "appointment" ? "Motif, précision pour le médecin..." : "Informations administratives utiles..."}
          onChange={(event) => onChange("notes", event.target.value)}
          disabled={disabled}
        />
      </div>
    </>
  );
}
