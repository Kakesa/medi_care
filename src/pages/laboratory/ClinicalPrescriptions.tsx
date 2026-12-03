import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiMessage } from "@/lib/apiError";
import { pharmacyStatusLabels, prescriptionService, type PrescriptionRecord } from "@/services/prescriptionService";

export default function ClinicalPrescriptions() {
  const { toast } = useToast();
  const [rows, setRows] = useState<PrescriptionRecord[]>([]);

  const load = async () => {
    try {
      setRows(await prescriptionService.list());
    } catch (error) {
      toast({ variant: "destructive", title: "Ordonnances indisponibles", description: apiMessage(error) });
    }
  };

  useEffect(() => { void load(); }, []);

  const publish = async (id: string) => {
    try {
      await prescriptionService.validate(id);
      await load();
      toast({ title: "Ordonnance transmise à la pharmacie" });
    } catch (error) {
      toast({ variant: "destructive", title: "Validation impossible", description: apiMessage(error) });
    }
  };

  const updateTreatmentStatus = async (prescriptionId: string, itemId: string, status: 'active' | 'suspended' | 'completed' | 'interrupted') => {
    const reason = window.prompt('Motif médical (obligatoire)')?.trim();
    if (!reason) return;
    try {
      await prescriptionService.updateItemStatus(prescriptionId, itemId, { status, reason });
      await load();
      toast({ title: 'Traitement mis à jour' });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Mise à jour impossible', description: apiMessage(error) });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Ordonnances</h1>
        <p className="mt-1 text-muted-foreground">Ordonnances issues des consultations, à valider pour la pharmacie.</p>
      </div>
      <div className="space-y-3">
        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">Aucune ordonnance pour le moment.</p>
        )}
        {rows.map((row) => (
          <Card key={row.id}>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">{row.patientName}</p>
                <Badge>{row.status === "draft" ? "Brouillon" : pharmacyStatusLabels[row.pharmacyStatus]}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{row.prescriberName}</p>
              {row.items.map((line) => (
                <div key={line.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
                  <p className="text-sm">{line.medication} · {line.dosage} · {line.posology} · {line.duration} · {line.treatmentStartDate ?? 'Dates non structurées'} · {line.administrationTimes.join(', ') || 'Horaires non structurés'} · {line.actualTreatmentEndAt ? `Fin réelle ${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(line.actualTreatmentEndAt))} · ` : ''}{line.instructions}</p>
                  <div className="flex items-center gap-2">
                    <Badge variant={line.treatmentStatus === 'active' ? 'default' : line.treatmentStatus === 'suspended' ? 'secondary' : 'outline'}>
                      {{ active: 'En cours', suspended: 'Suspendu', completed: 'Terminé', interrupted: 'Interrompu' }[line.treatmentStatus]}
                    </Badge>
                    {row.status === 'validated' && line.treatmentStatus !== 'completed' && line.treatmentStatus !== 'interrupted' && (
                      <Select value={line.treatmentStatus} onValueChange={(status) => void updateTreatmentStatus(row.id, line.id, status as 'active' | 'suspended' | 'completed' | 'interrupted')}>
                        <SelectTrigger aria-label={`Statut du traitement ${line.medication}`} className="w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="active">En cours</SelectItem>
                          <SelectItem value="suspended">Suspendre</SelectItem>
                          <SelectItem value="completed">Terminer</SelectItem>
                          <SelectItem value="interrupted">Interrompre</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              ))}
              {row.status === "draft" && <Button size="sm" onClick={() => void publish(row.id)}>Valider et transmettre</Button>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
