import { useEffect, useState } from "react";
import { Calendar, Users, Stethoscope, Clock, Activity, FileText, Check, X, AlertCircle } from "lucide-react";
import { StatCard } from "@/components/dashboard/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WorkspaceShell, type WorkspaceView } from "@/components/workspace/WorkspaceShell";
import { WorkspaceKanban, WorkspaceTable } from "@/components/workspace/WorkspaceViews";
import { ConsultationMoveMenu } from "@/components/workspace/ConsultationMoveMenu";
import { useAuth } from "@/contexts/AuthContext";
import { appointmentService } from "@/services/appointmentService";
import { consultationService } from "@/services/consultationService";
import { patientService } from "@/services/patientService";
import { receptionService } from "@/services/receptionService";
import type { Appointment, Consultation, Patient, Reception } from "@/types";
import { Link, useNavigate } from "react-router-dom";
import Patients from "@/pages/Patients";
import Consultations from "@/pages/Consultations";
import { useToast } from "@/hooks/use-toast";
import { apiMessage } from "@/lib/apiError";
import { consultationWorkflowStages, getConsultationWorkflowStage, type ConsultationWorkflowStage } from "@/lib/consultationWorkflow";
import { NurseShiftBoard } from "@/components/nursing/NurseShiftBoard";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function DoctorDashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [receptionRequests, setReceptionRequests] = useState<Reception[]>([]);

  useEffect(() => {
    const load = async () => {
      const [appointmentResult, consultationResult, patientResult] = await Promise.allSettled([
        appointmentService.getAll({ limit: 100 }),
        consultationService.getAll({ limit: 100 }),
        patientService.getAll({ limit: 100 }),
      ]);
      if (appointmentResult.status === "fulfilled") setAppointments(appointmentResult.value.data);
      if (consultationResult.status === "fulfilled") setConsultations(consultationResult.value.data);
      if (patientResult.status === "fulfilled") setPatients(patientResult.value.data);
    };
    void load();
    const refresh = () => void load();
    window.addEventListener("consultations:refresh", refresh);
    return () => window.removeEventListener("consultations:refresh", refresh);
  }, []);

  useEffect(() => {
    let active = true;
    const loadReceptionRequests = async () => {
      try {
        const requests = await receptionService.getWaiting();
        if (active) setReceptionRequests(requests);
      } catch (error) {
        if (active) toast({ variant: "destructive", title: "Demandes indisponibles", description: apiMessage(error) });
      }
    };
    const refresh = () => void loadReceptionRequests();
    void loadReceptionRequests();
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [toast]);

  const todayAppointments = appointments.filter((appointment) => appointment.date === todayIso() && appointment.status !== "cancelled");
  const pendingAppointments = appointments.filter((appointment) => appointment.status === "pending");
  const patientRequests = pendingAppointments.filter((appointment) => appointment.requestedBy === "patient");

  const respond = async (id: string, decision: "accept" | "decline") => {
    setRespondingId(id);
    try {
      const updated = decision === "accept"
        ? await appointmentService.accept(id)
        : await appointmentService.decline(id);
      setAppointments((current) => current.map((item) => item.id === id ? updated : item));
      window.dispatchEvent(new Event("notifications:refresh"));
      toast({ title: decision === "accept" ? "Demande acceptée" : "Demande refusée", description: "Le patient est informé." });
    } catch (error) {
      toast({ variant: "destructive", title: "Réponse impossible", description: apiMessage(error) });
    } finally {
      setRespondingId(null);
    }
  };

  if (user?.role === "DOCTOR") {
    return (
      <DoctorWorkspace
        appointments={appointments}
        consultations={consultations}
        patientRequests={patientRequests}
        receptionRequests={receptionRequests}
        respondingId={respondingId}
        onConsultationUpdate={(updated) => setConsultations((current) =>
          current.map((item) => item.id === updated.id ? updated : item)
        )}
        onRespond={respond}
      />
    );
  }

  const myConsultations = consultations;

  const stats = [
    {
      title: "RDV aujourd'hui",
      value: todayAppointments.length,
      change: `${pendingAppointments.length} en attente`,
      changeType: "neutral" as const,
      icon: Calendar,
      iconColor: "bg-primary/10 text-primary"
    },
    {
      title: "Mes patients",
      value: patients.length,
      change: "Patients suivis",
      changeType: "positive" as const,
      icon: Users,
      iconColor: "bg-info/10 text-info"
    },
    {
      title: "Consultations ce mois",
      value: myConsultations.length,
      change: "Dossiers enregistrés",
      changeType: "positive" as const,
      icon: Stethoscope,
      iconColor: "bg-success/10 text-success"
    },
    {
      title: "En cours",
      value: myConsultations.filter(c => c.status === 'in_progress').length,
      change: "Consultations actives",
      changeType: "neutral" as const,
      icon: Activity,
      iconColor: "bg-warning/10 text-warning"
    },
  ];

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; label: string }> = {
      confirmed: { variant: "default", label: "Confirmé" },
      pending: { variant: "secondary", label: "En attente" },
      cancelled: { variant: "destructive", label: "Annulé" },
      completed: { variant: "outline", label: "Terminé" }
    };
    const { variant, label } = variants[status] || { variant: "outline", label: status };
    return <Badge variant={variant}>{label}</Badge>;
  };

  const compactStats = [
    { label: "RDV", value: todayAppointments.length, card: "border-primary/25 bg-primary/10", number: "text-primary" },
    { label: "Patients", value: patients.length, card: "border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/50", number: "text-sky-800 dark:text-sky-200" },
    { label: "Consult.", value: myConsultations.length, card: "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/50", number: "text-emerald-800 dark:text-emerald-200" },
    { label: "En cours", value: myConsultations.filter((item) => item.status === "in_progress").length, card: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40", number: "text-amber-800 dark:text-amber-200" },
  ];

  return (
    <div className="space-y-4 md:space-y-8">
      <div className="animate-fade-in">
        <h1 className="text-lg font-bold leading-tight text-foreground md:text-3xl">
          {user?.role === 'NURSE' ? `Bonjour, ${user.firstName}` : `Bonjour, Dr. ${user?.lastName || 'Médecin'}`}
        </h1>
        <p className="mt-1 hidden text-muted-foreground md:block">
          Voici votre planning et activité du jour
        </p>
      </div>
      {user?.role === 'NURSE' && <NurseShiftBoard />}

      <div className="grid grid-cols-4 gap-1.5 sm:hidden">
        {compactStats.map((stat) => (
          <div key={stat.label} className={`rounded-xl border px-1.5 py-1.5 ${stat.card}`}>
            <p className="truncate text-[10px] font-medium leading-tight text-foreground/80">{stat.label}</p>
            <p className={`text-lg font-bold tabular-nums leading-none ${stat.number}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Stats grid */}
      <div className="hidden gap-6 sm:grid sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat, index) => (
          <StatCard
            key={stat.title}
            {...stat}
            delay={index * 50}
          />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Today's appointments */}
        <Card className="card-elevated">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              Rendez-vous du jour
            </CardTitle>
            <div className="flex gap-2">
              <Link to="/dashboard/appointments">
                <Button size="sm">Planifier RDV</Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {todayAppointments.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">
                Aucun rendez-vous aujourd'hui
              </p>
            ) : (
              todayAppointments.slice(0, 5).map((apt) => (
                <div key={apt.id} className="flex items-center justify-between p-3 rounded-lg bg-secondary/50">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                      <Clock className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-medium">{apt.patientName}</p>
                      <p className="text-sm text-muted-foreground">
                        {apt.time} • {apt.duration} min
                      </p>
                    </div>
                  </div>
                  {getStatusBadge(apt.status)}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent consultations */}
        <Card className="card-elevated">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Stethoscope className="h-5 w-5 text-primary" />
              Consultations récentes
            </CardTitle>
            <div className="flex gap-2">
              <Link to="/dashboard/consultations">
                <Button size="sm">Nouvelle consultation</Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {myConsultations.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">
                Aucune consultation récente
              </p>
            ) : (
              myConsultations.slice(0, 5).map((cons) => (
                <div key={cons.id} className="flex items-center justify-between p-3 rounded-lg bg-secondary/50">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success/10">
                      <FileText className="h-5 w-5 text-success" />
                    </div>
                    <div>
                      <p className="font-medium">{cons.patientName}</p>
                      <p className="text-sm text-muted-foreground">
                        {cons.plainte || "Consultation"}
                      </p>
                    </div>
                  </div>
                  <Badge variant={cons.status === 'completed' ? 'default' : 'secondary'}>
                    {cons.status === 'completed' ? 'Terminée' : 'En cours'}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {patientRequests.length > 0 && (
        <Card className="card-elevated">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              Demandes de patients
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {patientRequests.map((appointment) => (
              <div key={appointment.id} className="flex flex-col items-start gap-3 rounded-lg bg-secondary/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{appointment.patientName}</p>
                  <p className="text-sm text-muted-foreground">{appointment.date} à {appointment.time}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => respond(appointment.id, "accept")} disabled={respondingId === appointment.id}>
                    <Check className="mr-1 h-4 w-4" />Accepter
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => respond(appointment.id, "decline")} disabled={respondingId === appointment.id}>
                    <X className="mr-1 h-4 w-4" />Refuser
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Patients to follow up */}
      <Card className="card-elevated">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Patients à suivre
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {patients.slice(0, 6).map((patient) => {
              const lastConsultation = myConsultations.find(c => c.patientId === patient.id);
              return (
                <div key={patient.id} className="p-4 rounded-lg border bg-card">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-semibold">
                      {patient.firstName[0]}{patient.lastName[0]}
                    </div>
                    <div>
                      <p className="font-medium">{patient.firstName} {patient.lastName}</p>
                      <p className="text-xs text-muted-foreground">
                        Dernier: {lastConsultation?.date || "—"}
                      </p>
                    </div>
                  </div>
                  {lastConsultation?.followUpDate && (
                    <p className="mt-2 text-xs text-warning">
                      Suivi prévu: {lastConsultation.followUpDate}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

type DoctorWorkItem = {
  key: string;
  id: string;
  kind: "consultation" | "appointment" | "reception";
  patientName: string;
  doctorName: string;
  reason: string;
  date: string;
  time?: string;
  status: ConsultationWorkflowStage | "cancelled";
  statusLabel: string;
  priority?: string;
  consultation?: Consultation;
  appointment?: Appointment;
  reception?: Reception;
};

const doctorStatusOptions = [
  { value: "all", label: "Tous les statuts" },
  { value: "todo", label: "À traiter" },
  { value: "in_progress", label: "En cours" },
  { value: "treatment_review", label: "En revue de traitement" },
  { value: "completed", label: "Terminées" },
  { value: "cancelled", label: "Annulées" },
];

function DoctorWorkspace({
  appointments,
  consultations,
  patientRequests,
  receptionRequests,
  respondingId,
  onConsultationUpdate,
  onRespond,
}: {
  appointments: Appointment[];
  consultations: Consultation[];
  patientRequests: Appointment[];
  receptionRequests: Reception[];
  respondingId: string | null;
  onConsultationUpdate: (consultation: Consultation) => void;
  onRespond: (id: string, decision: "accept" | "decline") => void;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [view, setView] = useState<WorkspaceView>("summary");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [groupBy, setGroupBy] = useState("none");
  const linkedAppointmentIds = new Set(consultations.map((item) => item.appointmentId).filter(Boolean));
  const items: DoctorWorkItem[] = [
    ...receptionRequests.map((request) => ({
      key: `reception-${request.id}`,
      id: request.id,
      kind: "reception" as const,
      patientName: request.patientName,
      doctorName: request.assignedDoctor || "Médecin destinataire",
      reason: request.consultationType || request.reason,
      date: request.scheduledDate || request.createdAt,
      time: request.scheduledTime || request.arrivalTime,
      status: "todo" as const,
      statusLabel: request.status === "waiting" ? "En attente" : "À traiter",
      priority: request.priority,
      reception: request,
    })),
    ...consultations.map((item) => {
      const status = getConsultationWorkflowStage(item.status);
      return {
        key: `consultation-${item.id}`,
        id: item.id,
        kind: "consultation" as const,
        patientName: item.patientName,
        doctorName: item.doctorName,
        reason: item.plainte?.trim() || "Consultation",
        date: item.date,
        status,
        statusLabel: consultationWorkflowStages.find((workflowStatus) => workflowStatus.value === status)?.label ?? "En cours",
        consultation: item,
      };
    }),
    ...appointments
      .filter((item) => !linkedAppointmentIds.has(item.id))
      .map((item) => {
        const defaultStatus: ConsultationWorkflowStage | "cancelled" = item.status === "cancelled"
          ? "cancelled"
          : item.status === "completed"
            ? "completed"
            : "todo";
        const status = defaultStatus;
        return {
          key: `appointment-${item.id}`,
          id: item.id,
          kind: "appointment" as const,
          patientName: item.patientName,
          doctorName: item.doctorName,
          reason: item.type === "emergency"
            ? "Urgence"
            : item.type === "followup"
              ? "Suivi"
              : item.type === "exam"
                ? "Examen"
                : "Consultation",
          date: item.date,
          time: item.time,
          status,
          statusLabel: consultationWorkflowStages.find((stage) => stage.value === status)?.label ?? "Annulée",
          priority: item.type === "emergency" ? "Urgence" : undefined,
          appointment: item,
        };
      }),
  ];
  const consultationItems = items.filter((item) => item.kind === "consultation");
  const changeStatus = async (id: string, status: ConsultationWorkflowStage) => {
    try {
      const updated = status === "completed"
        ? await consultationService.complete(id)
        : await consultationService.update(id, { status });
      onConsultationUpdate(updated);
      window.dispatchEvent(new Event("notifications:refresh"));
      toast({
        title: status === "completed" ? "Consultation terminée" : "Statut mis à jour",
        description: status === "completed"
          ? "La clôture de la consultation a été enregistrée."
          : "Le nouveau statut de la consultation a été enregistré.",
      });
    } catch (error) {
      toast({ variant: "destructive", title: "Mise à jour impossible", description: apiMessage(error) });
    }
  };
  const renderMoveMenu = (item: DoctorWorkItem, showStatusLabel = false) => {
    if (!item.consultation) return null;
    const currentStage = consultationWorkflowStages.find((stage) => stage.value === item.status);
    if (!currentStage) return null;
    return (
      <ConsultationMoveMenu
        patientName={item.patientName}
        currentStage={currentStage.value}
        itemLabel="la consultation"
        showStatusLabel={showStatusLabel}
        onMove={(status) => changeStatus(item.id, status)}
      />
    );
  };
  const takeReceptionRequest = (request: Reception) => {
    navigate("/dashboard/consultations", { state: { openReceptionId: request.id } });
  };
  const statusClassName = (status: DoctorWorkItem["status"]) => (
    consultationWorkflowStages.find((workflowStatus) => workflowStatus.value === status)?.className
      ?? "border-destructive/30 bg-destructive/10 text-destructive"
  );

  const query = searchQuery.trim().toLocaleLowerCase("fr");
  const filteredItems = items.filter((item) => {
    const matchesQuery = !query
      || item.patientName.toLocaleLowerCase("fr").includes(query)
      || item.doctorName.toLocaleLowerCase("fr").includes(query)
      || item.reason.toLocaleLowerCase("fr").includes(query)
      || item.id.toLocaleLowerCase("fr").includes(query);
    return matchesQuery && (statusFilter === "all" || item.status === statusFilter);
  });
  const groupOptions = [
    { value: "none", label: "Sans regroupement" },
    { value: "status", label: "Par statut" },
    { value: "doctor", label: "Par médecin" },
  ];
  const getGroupLabel = (item: DoctorWorkItem) => groupBy === "doctor"
    ? item.doctorName || "Médecin non renseigné"
    : item.statusLabel;
  const groupedItems = groupBy === "none"
    ? [{ label: "", rows: filteredItems }]
    : Array.from(new Set(filteredItems.map(getGroupLabel))).map((label) => ({
      label,
      rows: filteredItems.filter((item) => getGroupLabel(item) === label),
    }));
  const columns = [
    { id: "todo", title: "À traiter" },
    { id: "in_progress", title: "En cours" },
    { id: "treatment_review", title: "En revue de traitement" },
    { id: "completed", title: "Terminé" },
  ];
  const chartData = [
    { name: "À traiter", value: items.filter((item) => item.status === "todo").length, color: "hsl(var(--primary))" },
    { name: "En cours", value: items.filter((item) => item.status === "in_progress").length, color: "hsl(var(--warning))" },
    { name: "En revue de traitement", value: items.filter((item) => item.status === "treatment_review").length, color: "hsl(var(--info))" },
    { name: "Terminées", value: items.filter((item) => item.status === "completed").length, color: "hsl(var(--success))" },
  ];
  const todayConsultations = consultations.filter((item) => item.date === todayIso());
  const emergencyAppointments = appointments.filter((item) => item.type === "emergency" && item.status !== "cancelled");
  const recentItems = [...items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const recordReference = (item: DoctorWorkItem) => item.id.slice(-8).toUpperCase();
  const formatDate = (date: string) => {
    if (!date) return "—";
    const parsed = new Date(`${date.slice(0, 10)}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("fr-FR");
  };
  const openItem = (item: DoctorWorkItem) => {
    if (item.consultation) {
      navigate("/dashboard/consultations", { state: { openConsultationId: item.id } });
    } else if (item.reception) {
      navigate(`/dashboard/patients/${item.reception.patientId}`);
    } else {
      navigate("/dashboard/appointments");
    }
  };
  const tableColumns = [
    { label: "Consultation" },
    { label: "Patient" },
    { label: "Médecin" },
    { label: "Motif" },
    { label: "Priorité" },
    { label: "Statut" },
    { label: "Créée le" },
    { label: "Date prévue" },
    { label: "Actions" },
  ];

  return (
    <WorkspaceShell
      title="Espace Médecin"
      description="Suivez vos consultations, vos rendez-vous et les demandes des patients."
      view={view}
      onViewChange={setView}
      searchQuery={searchQuery}
      onSearchQueryChange={setSearchQuery}
      searchPlaceholder="Rechercher un patient, un médecin ou un motif..."
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      statusOptions={doctorStatusOptions}
      groupBy={groupBy}
      onGroupByChange={setGroupBy}
      groupOptions={groupOptions}
      action={(
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link to="/dashboard/appointments">Planifier un RDV</Link></Button>
          <Button variant="hero" asChild><Link to="/dashboard/consultations">Nouvelle consultation</Link></Button>
        </div>
      )}
    >
      {view === "patients" ? <Patients /> : view === "consultations" ? <Consultations /> : <>
      {view !== "summary" && (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Les changements de statut sont enregistrés sur la consultation.
        </p>
      )}
      {view === "summary" && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Consultations du jour", value: todayConsultations.length, icon: Calendar, tone: "text-primary bg-primary/10" },
              { label: "Consultations en cours", value: consultationItems.filter((item) => item.status === "in_progress").length, icon: Activity, tone: "text-warning bg-warning/10" },
              { label: "Consultations à traiter", value: consultationItems.filter((item) => item.status === "todo").length, icon: Clock, tone: "text-info bg-info/10" },
              { label: "Consultations terminées", value: consultationItems.filter((item) => item.status === "completed").length, icon: Check, tone: "text-success bg-success/10" },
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
              <CardHeader><CardTitle>Répartition de l’activité</CardTitle></CardHeader>
              <CardContent>
                {items.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">Aucune consultation ou rendez-vous à afficher.</p>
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
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Activité récente</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {recentItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune activité récente.</p>
                ) : recentItems.map((item) => (
                  <button key={item.key} type="button" onClick={() => openItem(item)} className="flex w-full items-center justify-between gap-3 rounded-lg bg-secondary/50 p-3 text-left transition-colors hover:bg-secondary">
                    <span className="min-w-0"><span className="block truncate font-medium">{item.patientName}</span><span className="block truncate text-xs text-muted-foreground">{item.reason} · {formatDate(item.date)}</span></span>
                    <Badge variant="outline" className={statusClassName(item.status)}>{item.statusLabel}</Badge>
                  </button>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-warning" />À surveiller</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {emergencyAppointments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun rendez-vous urgent à signaler.</p>
              ) : emergencyAppointments.slice(0, 4).map((appointment) => (
                <button key={appointment.id} type="button" onClick={() => navigate("/dashboard/appointments")} className="flex w-full items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/5 p-3 text-left">
                  <span><span className="block font-medium">{appointment.patientName}</span><span className="text-sm text-muted-foreground">Urgence · {formatDate(appointment.date)} à {appointment.time}</span></span>
                  <Badge variant="outline" className="border-warning/40 text-warning">Prioritaire</Badge>
                </button>
              ))}
              {consultations.filter((item) => item.status === "in_progress").length > 0 && (
                <p className="text-xs text-muted-foreground">Les consultations en cours restent visibles dans les vues Liste et Tableau.</p>
              )}
            </CardContent>
          </Card>

          {patientRequests.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Demandes de rendez-vous à traiter</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {patientRequests.map((appointment) => (
                  <div key={appointment.id} className="flex flex-col gap-3 rounded-lg bg-secondary/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div><p className="font-medium">{appointment.patientName}</p><p className="text-sm text-muted-foreground">{formatDate(appointment.date)} à {appointment.time}</p></div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => onRespond(appointment.id, "accept")} disabled={respondingId === appointment.id}><Check className="mr-1 h-4 w-4" />Accepter</Button>
                      <Button size="sm" variant="outline" onClick={() => onRespond(appointment.id, "decline")} disabled={respondingId === appointment.id}><X className="mr-1 h-4 w-4" />Refuser</Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {view === "board" && (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Le tableau affiche les consultations enregistrées. Cliquez sur le statut d’une consultation pour le modifier.
        </p>
      )}
      {view === "board" && (
        <WorkspaceKanban<DoctorWorkItem>
          columns={columns.map((column) => ({
            ...column,
              items: filteredItems.filter((item) => (item.consultation || item.reception) && item.status === column.id),
          }))}
          getKey={(item) => item.key}
          renderCard={(item) => (
            <Card className="cursor-pointer p-4 transition-shadow hover:shadow-md" onClick={() => openItem(item)}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{item.patientName}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Réf. {recordReference(item)}</p>
                  {item.reception && <p className="text-xs text-muted-foreground">Dossier · {item.reception.patientId.slice(-8).toUpperCase()}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {item.consultation ? (
                    renderMoveMenu(item, true)
                  ) : (
                    <Badge variant="outline" className={statusClassName(item.status)}>{item.statusLabel}</Badge>
                  )}
                </div>
              </div>
              <p className="mt-3 line-clamp-2 text-sm text-foreground/80">{item.reason}</p>
              <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                <p>{formatDate(item.date)}{item.time ? ` · ${item.time}` : ""}</p>
                <p>{item.doctorName || "Médecin non renseigné"}</p>
                {item.reception?.serviceName && <p>{item.reception.serviceName}</p>}
                {item.reception?.notes && <p className="line-clamp-2">{item.reception.notes}</p>}
                {item.priority && <Badge variant="outline" className="mt-1 border-warning/40 text-warning">{item.priority}</Badge>}
                {item.reception && (
                  <div className="mt-2 flex flex-wrap items-center gap-2" onClick={(event) => event.stopPropagation()}>
                    <Button size="sm" onClick={() => takeReceptionRequest(item.reception!)}>Commencer la consultation</Button>
                    {item.reception.source !== "consultation_request" && (
                      <Select value={item.reception.status} onValueChange={(value) => void updateReceptionStatus(item.reception!, value as Reception["status"])}>
                        <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="waiting">En attente</SelectItem>
                          <SelectItem value="in_consultation">Pris en charge</SelectItem>
                          <SelectItem value="completed">Terminé</SelectItem>
                          <SelectItem value="cancelled">Annulé</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}
        />
      )}

      {view === "list" && (
        <WorkspaceTable
          columns={tableColumns}
          emptyMessage="Aucune consultation ou rendez-vous ne correspond à ces critères."
          grouped={groupedItems.map((group) => ({
            label: group.label,
            rows: group.rows.map((item) => ({
              key: item.key,
              ariaLabel: `Ouvrir ${item.patientName}, ${item.reason}`,
              onClick: () => openItem(item),
              cells: [
                <span className="font-medium">{recordReference(item)}</span>,
                item.patientName,
                item.doctorName || "—",
                item.reason,
                item.priority ? <Badge variant="outline" className="border-warning/40 text-warning">{item.priority}</Badge> : "—",
                <Badge variant="outline" className={statusClassName(item.status)}>{item.statusLabel}</Badge>,
                item.appointment ? formatDate(item.appointment.createdAt) : "—",
                `${formatDate(item.date)}${item.time ? ` · ${item.time}` : ""}`,
                renderMoveMenu(item),
              ],
            })),
          }))}
          rows={[]}
        />
      )}
      </>}
    </WorkspaceShell>
  );
}
