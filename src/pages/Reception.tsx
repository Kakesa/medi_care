import { useCallback, useEffect, useState } from "react";
import { 
  Clock,
  AlertTriangle,
  CheckCircle,
  Calendar,
  Stethoscope,
  XCircle,
  UserPlus,
  ArrowRight
} from "lucide-react";
import { PatientSelect } from "@/components/patients/PatientSelect";
import { WorkspaceShell, type WorkspaceView } from "@/components/workspace/WorkspaceShell";
import { WorkspaceKanban, WorkspaceTable } from "@/components/workspace/WorkspaceViews";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { receptionService } from "@/services/receptionService";
import { patientService } from "@/services/patientService";
import { personnelService } from "@/services/personnelService";
import { appointmentService } from "@/services/appointmentService";
import type { Appointment, Patient, Personnel, Reception } from "@/types";
import { apiMessage } from "@/lib/apiError";
import { Link, useNavigate } from "react-router-dom";
import Patients from "@/pages/Patients";
import Consultations from "@/pages/Consultations";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const priorityConfig = {
  low: { label: "Faible", color: "bg-info/10 text-info border-info/20" },
  medium: { label: "Moyen", color: "bg-warning/10 text-warning border-warning/20" },
  high: { label: "Élevé", color: "bg-orange-500/10 text-orange-500 border-orange-500/20" },
  urgent: { label: "Urgent", color: "bg-destructive/10 text-destructive border-destructive/20" }
};

const statusConfig = {
  waiting: { label: "En attente", color: "bg-muted text-muted-foreground", icon: Clock },
  in_consultation: { label: "En consultation", color: "bg-primary/10 text-primary", icon: Stethoscope },
  completed: { label: "Terminé", color: "bg-success/10 text-success", icon: CheckCircle },
  cancelled: { label: "Annulé", color: "bg-destructive/10 text-destructive", icon: XCircle }
};

const priorityOrder: Record<Reception["priority"], number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function ReceptionPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [receptionList, setReceptionList] = useState<Reception[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Personnel[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [view, setView] = useState<WorkspaceView>("summary");
  const [statusFilter, setStatusFilter] = useState("all");
  const [groupBy, setGroupBy] = useState("none");
  
  const [formData, setFormData] = useState({
    patientId: "",
    patientName: "",
    reason: "",
    priority: "low" as "low" | "medium" | "high" | "urgent",
    notes: "",
    isNewPatient: false,
    dateOfBirth: "",
    gender: "M" as "M" | "F"
  });

  const loadReception = useCallback(async () => {
    try {
      const [queue, patientResult, doctorResult] = await Promise.all([
        receptionService.getQueue({ limit: 100 }),
        patientService.getAll({ limit: 100 }),
        personnelService.getDoctors(),
      ]);
      setReceptionList(queue.data);
      setPatients(patientResult.data);
      setDoctors(doctorResult);
      try {
        setAppointments(await appointmentService.getByDate(todayIso()));
      } catch (error) {
        toast({ variant: "destructive", title: "Rendez-vous indisponibles", description: apiMessage(error) });
      }
    } catch (error) {
      toast({ variant: "destructive", title: "Erreur", description: apiMessage(error) });
    }
  }, [toast]);

  useEffect(() => {
    void loadReception();
  }, [loadReception]);

  const handleChange = (field: string, value: string | boolean) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async () => {
    if (!formData.reason || (formData.isNewPatient ? !formData.patientName : !formData.patientId)) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Veuillez remplir tous les champs obligatoires",
      });
      return;
    }
    if (formData.isNewPatient && !formData.dateOfBirth) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "La date de naissance est requise pour un nouveau patient",
      });
      return;
    }

    try {
      let patientId = formData.patientId;
      if (formData.isNewPatient) {
        const [firstName, ...rest] = formData.patientName.trim().split(/\s+/);
        const created = await patientService.create({
          firstName: firstName || formData.patientName,
          lastName: rest.join(" ") || firstName || "Inconnu",
          email: `accueil-${Date.now()}@patient.local`,
          phone: "",
          dateOfBirth: formData.dateOfBirth,
          gender: formData.gender,
          address: "",
        });
        patientId = created.id;
      }

      await receptionService.registerArrival({
        patientId,
        patientName: "",
        reason: formData.reason,
        priority: formData.priority,
        notes: formData.notes || undefined,
      });
      setIsDialogOpen(false);
      setFormData({
        patientId: "",
        patientName: "",
        reason: "",
        priority: "low",
        notes: "",
        isNewPatient: false,
        dateOfBirth: "",
        gender: "M"
      });
      toast({
        title: "Patient enregistré",
        description: "Le patient a été ajouté à la file d'attente",
      });
      await loadReception();
    } catch (error) {
      toast({ variant: "destructive", title: "Erreur", description: apiMessage(error) });
    }
  };

  const handleStatusChange = async (id: string, newStatus: Reception["status"], doctorId?: string) => {
    try {
      if (newStatus === "in_consultation" && doctorId) {
        await receptionService.assignDoctor(id, doctorId);
      } else {
        await receptionService.updateStatus(id, newStatus);
      }
      toast({
        title: "Statut mis à jour",
        description: `Le patient a été ${newStatus === "in_consultation" ? "pris en charge" : newStatus === "completed" ? "libéré" : "mis à jour"}`,
      });
      await loadReception();
    } catch (error) {
      toast({ variant: "destructive", title: "Erreur", description: apiMessage(error) });
    }
  };

  const query = searchQuery.trim().toLocaleLowerCase("fr");
  const filteredList = receptionList.filter((entry) => {
    const matchesQuery = !query
      || entry.patientName.toLocaleLowerCase("fr").includes(query)
      || entry.reason.toLocaleLowerCase("fr").includes(query)
      || entry.id.toLocaleLowerCase("fr").includes(query)
      || entry.assignedDoctor?.toLocaleLowerCase("fr").includes(query);
    return matchesQuery && (statusFilter === "all" || entry.status === statusFilter);
  }).sort((a, b) => {
    if (a.status === "waiting" && b.status !== "waiting") return -1;
    if (a.status !== "waiting" && b.status === "waiting") return 1;
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  });

  const waitingCount = receptionList.filter(r => r.status === "waiting").length;
  const inConsultationCount = receptionList.filter(r => r.status === "in_consultation").length;
  const waitingPatients = receptionList
    .filter((entry) => entry.status === "waiting")
    .sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
  const newPatientIds = new Set(patients
    .filter((patient) => patient.createdAt.slice(0, 10) === todayIso())
    .map((patient) => patient.id));
  const isNewArrival = (entry: Reception) => newPatientIds.has(entry.patientId)
    && entry.createdAt.slice(0, 10) === todayIso();
  const groupedEntries = groupBy === "none"
    ? [{ label: "", entries: filteredList }]
    : Array.from(new Set(filteredList.map((entry) => {
      if (groupBy === "priority") return priorityConfig[entry.priority].label;
      if (groupBy === "doctor") return entry.assignedDoctor || "Non orienté";
      return statusConfig[entry.status].label;
    }))).map((label) => ({
      label,
      entries: filteredList.filter((entry) => (
        (groupBy === "priority" ? priorityConfig[entry.priority].label
          : groupBy === "doctor" ? entry.assignedDoctor || "Non orienté"
            : statusConfig[entry.status].label) === label
      )),
    }));
  const chartData = [
    { name: "En attente", value: waitingCount, color: "hsl(var(--warning))" },
    { name: "En consultation", value: inConsultationCount, color: "hsl(var(--primary))" },
    { name: "Terminés", value: receptionList.filter((entry) => entry.status === "completed").length, color: "hsl(var(--success))" },
    { name: "Annulés", value: receptionList.filter((entry) => entry.status === "cancelled").length, color: "hsl(var(--muted-foreground))" },
  ];
  const todayArrivals = patients.filter((patient) => patient.createdAt.slice(0, 10) === todayIso()).length;
  const recentEntries = [...receptionList].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const statusOptions = [
    { value: "all", label: "Tous les statuts" },
    { value: "waiting", label: "En attente" },
    { value: "in_consultation", label: "En consultation" },
    { value: "completed", label: "Terminé" },
    { value: "cancelled", label: "Annulé" },
  ];
  const groupOptions = [
    { value: "none", label: "Sans regroupement" },
    { value: "status", label: "Par statut" },
    { value: "priority", label: "Par priorité" },
    { value: "doctor", label: "Par médecin" },
  ];
  const queueColumns = [
    { id: "new", label: "Nouveaux patients", items: filteredList.filter((entry) => entry.status === "waiting" && isNewArrival(entry)) },
    { id: "waiting", label: "En attente de consultation", items: filteredList.filter((entry) => entry.status === "waiting" && !isNewArrival(entry)) },
    { id: "in_consultation", label: "En cours de prise en charge", items: filteredList.filter((entry) => entry.status === "in_consultation") },
    { id: "completed", label: "Orientés / Terminés", items: filteredList.filter((entry) => entry.status === "completed") },
  ];
  const formatDate = (date: string) => {
    if (!date) return "—";
    const parsed = new Date(`${date.slice(0, 10)}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("fr-FR");
  };
  const renderQueueActions = (entry: Reception) => (
    <div className="flex flex-wrap items-center gap-2" onClick={(event) => event.stopPropagation()}>
      {entry.status === "waiting" && (
        <Select onValueChange={(doctorId) => handleStatusChange(entry.id, "in_consultation", doctorId)}>
          <SelectTrigger className="h-8 w-auto text-xs">
            <span className="flex items-center">Orienter <ArrowRight className="ml-1 h-3.5 w-3.5" /></span>
          </SelectTrigger>
          <SelectContent>
            {doctors.map((doctor) => (
              <SelectItem key={doctor.id} value={doctor.id}>Dr. {doctor.firstName} {doctor.lastName}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {entry.status === "in_consultation" && (
        <Button variant="outline" size="sm" onClick={() => handleStatusChange(entry.id, "completed")}>
          <CheckCircle className="mr-1 h-4 w-4" />Terminer
        </Button>
      )}
    </div>
  );

  return (
    <WorkspaceShell
      title="Espace Réception"
      description="Organisez les arrivées, la file d’attente et l’orientation des patients."
      view={view}
      onViewChange={setView}
      searchQuery={view === "patients" || view === "consultations" ? "" : searchQuery}
      onSearchQueryChange={setSearchQuery}
      searchPlaceholder="Rechercher un patient, un dossier ou un motif..."
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      statusOptions={statusOptions}
      groupBy={groupBy}
      onGroupByChange={setGroupBy}
      groupOptions={groupOptions}
      action={(
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link to="/dashboard/appointments">Créer un rendez-vous</Link></Button>
          <Button variant="outline" asChild><Link to="/dashboard/consultations">Nouvelle consultation</Link></Button>
          <Button variant="hero" onClick={() => setIsDialogOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" />Enregistrer un patient
          </Button>
        </div>
      )}
      >
      {view === "patients" ? <Patients /> : view === "consultations" ? <Consultations /> : <>
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Enregistrer un patient</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="flex items-center gap-4">
                <Button 
                  variant={!formData.isNewPatient ? "default" : "outline"}
                  size="sm"
                  onClick={() => handleChange("isNewPatient", false)}
                >
                  Patient existant
                </Button>
                <Button 
                  variant={formData.isNewPatient ? "default" : "outline"}
                  size="sm"
                  onClick={() => handleChange("isNewPatient", true)}
                >
                  Nouveau patient
                </Button>
              </div>

              {formData.isNewPatient ? (
                <>
                <div className="space-y-2">
                  <Label>Nom du patient *</Label>
                  <Input 
                    value={formData.patientName}
                    onChange={(e) => handleChange("patientName", e.target.value)}
                    placeholder="Prénom Nom"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Date de naissance *</Label>
                    <Input type="date" value={formData.dateOfBirth} onChange={(e) => handleChange("dateOfBirth", e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label>Sexe *</Label>
                    <Select value={formData.gender} onValueChange={(v) => handleChange("gender", v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="M">Masculin</SelectItem>
                        <SelectItem value="F">Féminin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                </>
              ) : (
                <div className="space-y-2">
                  <Label>Sélectionner un patient *</Label>
                  <PatientSelect patients={patients} value={formData.patientId} onValueChange={(v) => handleChange("patientId", v)} />
                </div>
              )}

              <div className="space-y-2">
                <Label>Motif de visite *</Label>
                <Select value={formData.reason} onValueChange={(v) => handleChange("reason", v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionnez" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Consultation générale">Consultation générale</SelectItem>
                    <SelectItem value="Urgence">Urgence</SelectItem>
                    <SelectItem value="Suivi médical">Suivi médical</SelectItem>
                    <SelectItem value="Retrait résultats">Retrait résultats</SelectItem>
                    <SelectItem value="Vaccination">Vaccination</SelectItem>
                    <SelectItem value="Certificat médical">Certificat médical</SelectItem>
                    <SelectItem value="Autre">Autre</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Priorité *</Label>
                <Select value={formData.priority} onValueChange={(v) => handleChange("priority", v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Faible - Visite de routine</SelectItem>
                    <SelectItem value="medium">Moyen - Symptômes modérés</SelectItem>
                    <SelectItem value="high">Élevé - Symptômes importants</SelectItem>
                    <SelectItem value="urgent">Urgent - Nécessite attention immédiate</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Notes</Label>
                <Textarea 
                  value={formData.notes}
                  onChange={(e) => handleChange("notes", e.target.value)}
                  placeholder="Informations complémentaires..."
                  rows={3}
                />
              </div>

              <div className="flex gap-3 pt-4">
                <Button variant="outline" className="flex-1" onClick={() => setIsDialogOpen(false)}>
                  Annuler
                </Button>
                <Button variant="hero" className="flex-1" onClick={handleSubmit}>
                  Enregistrer
                </Button>
              </div>
            </div>
          </DialogContent>
      </Dialog>

      {view === "summary" && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Patients enregistrés aujourd’hui", value: todayArrivals, icon: UserPlus, tone: "text-primary bg-primary/10" },
              { label: "Consultations à programmer", value: appointments.filter((appointment) => appointment.status === "pending").length, icon: Calendar, tone: "text-info bg-info/10" },
              { label: "Patients en attente", value: waitingCount, icon: Clock, tone: "text-warning bg-warning/10" },
              { label: "Patients orientés", value: inConsultationCount, icon: Stethoscope, tone: "text-success bg-success/10" },
            ].map(({ label, value, icon: Icon, tone }) => (
              <Card key={label} className="p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span>
                  <div><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-bold tabular-nums">{value}</p></div>
                </div>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <div className="p-5 pb-2"><h2 className="font-semibold">Répartition de la file</h2></div>
              <div className="p-5 pt-0">
                {receptionList.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">Aucun patient dans la file.</p>
                ) : (
                  <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="h-56 min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={chartData.filter((entry) => entry.value > 0)} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={3}>
                            {chartData.filter((entry) => entry.value > 0).map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-2">
                      {chartData.map((entry) => (
                        <div key={entry.name} className="flex items-center gap-2 text-sm">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                          <span className="text-muted-foreground">{entry.name}</span>
                          <span className="ml-auto font-semibold tabular-nums">{entry.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <div className="p-5 pb-2"><h2 className="font-semibold">Activité récente</h2></div>
              <div className="space-y-3 p-5 pt-2">
                {recentEntries.length === 0 ? <p className="text-sm text-muted-foreground">Aucune activité récente.</p> : recentEntries.map((entry) => (
                  <button key={entry.id} type="button" onClick={() => navigate(`/dashboard/patients/${entry.patientId}`)} className="flex w-full items-center justify-between gap-3 rounded-lg bg-secondary/50 p-3 text-left transition-colors hover:bg-secondary">
                    <span className="min-w-0"><span className="block truncate font-medium">{entry.patientName}</span><span className="block truncate text-xs text-muted-foreground">{entry.arrivalTime} · {entry.reason}</span></span>
                    <Badge variant="outline" className={statusConfig[entry.status].color}>{statusConfig[entry.status].label}</Badge>
                  </button>
                ))}
              </div>
            </Card>
          </div>

          <Card>
            <div className="flex items-center justify-between gap-3 p-5 pb-3">
              <div><h2 className="font-semibold">Patients en attente de prise en charge</h2><p className="mt-1 text-sm text-muted-foreground">Priorités élevées apparaissent en premier.</p></div>
              <Badge variant="secondary">{waitingCount}</Badge>
            </div>
            <div className="space-y-2 p-5 pt-0">
              {waitingPatients.slice(0, 5).map((entry) => (
                <div key={entry.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0"><p className="truncate font-medium">{entry.patientName}</p><p className="truncate text-sm text-muted-foreground">{entry.arrivalTime} · {entry.reason}</p></div>
                  <div className="flex items-center gap-2"><Badge variant="outline" className={priorityConfig[entry.priority].color}>{priorityConfig[entry.priority].label}</Badge>{renderQueueActions(entry)}</div>
                </div>
              ))}
              {waitingCount === 0 && <p className="text-sm text-muted-foreground">Aucun patient en attente.</p>}
            </div>
          </Card>
        </div>
      )}

      {view === "board" && (
        <WorkspaceKanban
          columns={queueColumns}
          getKey={(entry) => entry.id}
          renderCard={(entry) => {
            const StatusIcon = statusConfig[entry.status].icon;
            return (
              <Card
                className={`cursor-pointer p-4 transition-shadow hover:shadow-md ${entry.priority === "urgent" && entry.status === "waiting" ? "border-destructive/40 bg-destructive/5" : ""}`}
                onClick={() => navigate(`/dashboard/patients/${entry.patientId}`)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-semibold">{entry.patientName}</p><p className="mt-1 text-xs text-muted-foreground">Dossier · {entry.patientId.slice(-8).toUpperCase()}</p></div>
                  <Badge variant="outline" className={statusConfig[entry.status].color}><StatusIcon className="mr-1 h-3 w-3" />{statusConfig[entry.status].label}</Badge>
                </div>
                <p className="mt-3 line-clamp-2 text-sm text-foreground/80">{entry.reason}</p>
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>Arrivée à {entry.arrivalTime}</p>
                  <p>{entry.assignedDoctor || "Médecin à orienter"}</p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <Badge variant="outline" className={priorityConfig[entry.priority].color}>{priorityConfig[entry.priority].label}</Badge>
                  {renderQueueActions(entry)}
                </div>
              </Card>
            );
          }}
        />
      )}

      {view === "list" && (
        <WorkspaceTable
          columns={[
            { label: "Patient" },
            { label: "Dossier" },
            { label: "Motif" },
            { label: "Arrivée" },
            { label: "Médecin / service" },
            { label: "Priorité" },
            { label: "Statut" },
            { label: "Créé le" },
            { label: "Actions" },
          ]}
          rows={[]}
          grouped={groupedEntries.map((group) => ({
            label: group.label,
            rows: group.entries.map((entry) => ({
              key: entry.id,
              ariaLabel: `Ouvrir le dossier de ${entry.patientName}`,
              onClick: () => navigate(`/dashboard/patients/${entry.patientId}`),
              cells: [
                <span className="font-medium">{entry.patientName}</span>,
                entry.patientId.slice(-8).toUpperCase(),
                entry.reason,
                entry.arrivalTime,
                entry.assignedDoctor || "À orienter",
                <Badge variant="outline" className={priorityConfig[entry.priority].color}>{priorityConfig[entry.priority].label}</Badge>,
                <Badge variant="outline" className={statusConfig[entry.status].color}>{statusConfig[entry.status].label}</Badge>,
                formatDate(entry.createdAt),
                renderQueueActions(entry),
              ],
            })),
          }))}
          emptyMessage="Aucun patient ne correspond à ces critères."
        />
      )}
      </>}
    </WorkspaceShell>
  );
}
