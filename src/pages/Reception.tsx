import { useCallback, useEffect, useState } from "react";
import { 
  Clock,
  AlertTriangle,
  CheckCircle,
  Calendar,
  Stethoscope,
  XCircle,
  UserPlus,
  ArrowRight,
  CalendarPlus,
} from "lucide-react";
import { PatientSelect } from "@/components/patients/PatientSelect";
import { BloodPressureField } from "@/components/patients/BloodPressureField";
import { normalizeBloodPressure, validateBloodPressure } from "@/lib/bloodPressure";
import { StaffSchedulingFields } from "@/components/forms/StaffSchedulingFields";
import { WorkspaceShell, type WorkspaceView } from "@/components/workspace/WorkspaceShell";
import { WorkspaceKanban, WorkspaceTable } from "@/components/workspace/WorkspaceViews";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { useAuth } from "@/contexts/AuthContext";
import { receptionService } from "@/services/receptionService";
import { consultationService } from "@/services/consultationService";
import { patientService } from "@/services/patientService";
import { personnelService } from "@/services/personnelService";
import { appointmentService } from "@/services/appointmentService";
import type { Appointment, Consultation, Patient, Personnel, Reception, ReceptionPriority } from "@/types";
import { apiMessage } from "@/lib/apiError";
import { consultationWorkflowStages, getConsultationWorkflowStage } from "@/lib/consultationWorkflow";
import { Link, useNavigate } from "react-router-dom";
import Patients from "@/pages/Patients";
import Consultations from "@/pages/Consultations";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { CONSULTATION_REQUEST_TYPES } from "@/lib/consultationRequestTypes";

const priorityConfig = {
  low: { label: "Faible", color: "bg-info/10 text-info border-info/20" },
  medium: { label: "Moyen", color: "bg-warning/10 text-warning border-warning/20" },
  high: { label: "Élevé", color: "bg-orange-500/10 text-orange-500 border-orange-500/20" },
  urgent: { label: "Urgent", color: "bg-destructive/10 text-destructive border-destructive/20" }
};

const statusConfig = {
  to_process: { label: "À traiter", color: "bg-info/10 text-info", icon: Clock },
  waiting: { label: "En attente", color: "bg-muted text-muted-foreground", icon: Clock },
  in_consultation: { label: "En cours", color: "bg-primary/10 text-primary", icon: Stethoscope },
  completed: { label: "Terminé", color: "bg-success/10 text-success", icon: CheckCircle },
  cancelled: { label: "Annulé", color: "bg-destructive/10 text-destructive", icon: XCircle }
};

const priorityOrder: Record<Reception["priority"], number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

type ReceptionBoardColumn = "todo" | "in_progress" | "treatment_review" | "completed";

type ReceptionBoardItem = {
  key: string;
  patientId: string;
  patientName: string;
  reason: string;
  doctorName: string;
  doctorId?: string;
  detail: string;
  column: ReceptionBoardColumn;
  statusLabel: string;
  priority?: ReceptionPriority;
  serviceName?: string;
  consultationType?: string;
  reception?: Reception;
};

function receptionFallbackColumn(entry: Reception): ReceptionBoardColumn {
  if (entry.consultationStatus) return getConsultationWorkflowStage(entry.consultationStatus);
  if (entry.status === "completed") return "completed";
  if (entry.status === "in_consultation") return "in_progress";
  return "todo";
}

function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function emptyConsultationRequest() {
  return {
    patientId: "",
    doctorId: "",
    date: todayIso(),
    time: "09:00",
    duration: "30",
    consultationType: "",
    priority: "medium" as ReceptionPriority,
    notes: "",
  };
}

export default function ReceptionPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const canCompleteConsultation = user?.role === "HOSPITAL_ADMIN";
  const [receptionList, setReceptionList] = useState<Reception[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Personnel[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isConsultationRequestOpen, setIsConsultationRequestOpen] = useState(false);
  const [isSavingConsultationRequest, setIsSavingConsultationRequest] = useState(false);
  const [consultationRequest, setConsultationRequest] = useState(emptyConsultationRequest);
  const [searchedPatients, setSearchedPatients] = useState<Patient[]>([]);
  const [view, setView] = useState<WorkspaceView>("summary");
  const [statusFilter, setStatusFilter] = useState("all");
  const [groupBy, setGroupBy] = useState("none");
  const [doctorFilter, setDoctorFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  
  const [formData, setFormData] = useState({
    firstName: "",
    postName: "",
    lastName: "",
    gender: "M" as "M" | "F",
    dateOfBirth: "",
    weight: "",
    temperature: "",
    tension: "",
    saturation: "",
    phone: "",
    address: "",
    reason: "",
    priority: "low" as "low" | "medium" | "high" | "urgent",
    notes: "",
  });

  const loadReception = useCallback(async () => {
    try {
      const [queue, consultationResult, patientResult, doctorResult] = await Promise.all([
        receptionService.getQueue({ limit: 100 }),
        consultationService.getAll({ limit: 100 }),
        patientService.getAll({ limit: 100 }),
        personnelService.getDoctors(),
      ]);
      setReceptionList(queue.data);
      setConsultations(consultationResult.data);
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

  const searchRequestPatients = useCallback(async (search: string) => {
    if (!search.trim()) return;
    try {
      const result = await patientService.getAll({ limit: 40, search: search.trim() });
      setSearchedPatients(result.data);
    } catch (error) {
      toast({ variant: "destructive", title: "Recherche impossible", description: apiMessage(error) });
    }
  }, [toast]);

  useEffect(() => {
    void loadReception();
  }, [loadReception]);

  useEffect(() => {
    if (view !== "board") return;
    let active = true;
    const refresh = async () => {
      try {
        const [queue, consultationResult] = await Promise.all([
          receptionService.getQueue({ limit: 100 }),
          consultationService.getAll({ limit: 100 }),
        ]);
        if (!active) return;
        setReceptionList(queue.data);
        setConsultations(consultationResult.data);
      } catch {
        // Le tableau garde ses dernières données jusqu'au prochain rafraîchissement.
      }
    };
    const onRefresh = () => void refresh();
    onRefresh();
    const interval = window.setInterval(onRefresh, 30000);
    window.addEventListener("focus", onRefresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onRefresh);
    };
  }, [view]);

  const handleChange = (field: string, value: string | boolean) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleConsultationRequestChange = (field: string, value: string) => {
    setConsultationRequest((current) => {
      switch (field) {
        case "patientId": return { ...current, patientId: value };
        case "doctorId": return { ...current, doctorId: value };
        case "date": return { ...current, date: value };
        case "time": return { ...current, time: value };
        case "duration": return { ...current, duration: value };
        case "consultationType": return { ...current, consultationType: value };
        case "priority": return { ...current, priority: value as ReceptionPriority };
        case "notes": return { ...current, notes: value };
        default: return current;
      }
    });
  };

  const submitConsultationRequest = async () => {
    const duration = Number(consultationRequest.duration);
    if (
      !consultationRequest.patientId
      || !consultationRequest.doctorId
      || !consultationRequest.consultationType
      || !consultationRequest.date
      || !consultationRequest.time
      || !Number.isInteger(duration)
      || duration < 5
      || duration > 480
    ) {
      toast({
        variant: "destructive",
        title: "Informations requises",
        description: "Sélectionnez un patient, un médecin, un type de consultation et un horaire valide.",
      });
      return;
    }
    const consultationType = CONSULTATION_REQUEST_TYPES.find((type) => type === consultationRequest.consultationType);
    if (!consultationType) {
      toast({ variant: "destructive", title: "Type invalide", description: "Sélectionnez un type de consultation dans la liste." });
      return;
    }
    setIsSavingConsultationRequest(true);
    try {
      await receptionService.createConsultationRequest({
        patientId: consultationRequest.patientId,
        doctorId: consultationRequest.doctorId,
        consultationType,
        date: consultationRequest.date,
        time: consultationRequest.time,
        duration,
        priority: consultationRequest.priority,
        notes: consultationRequest.notes || undefined,
      });
      setIsConsultationRequestOpen(false);
      setConsultationRequest(emptyConsultationRequest());
      window.dispatchEvent(new Event("notifications:refresh"));
      toast({ title: "Demande transmise", description: "La demande est dans la file du médecin sélectionné." });
      await loadReception();
    } catch (error) {
      toast({ variant: "destructive", title: "Demande non enregistrée", description: apiMessage(error) });
    } finally {
      setIsSavingConsultationRequest(false);
    }
  };

  const handleSubmit = async () => {
    if (!formData.reason) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Veuillez remplir le motif de visite.",
      });
      return;
    }
    if (
      !formData.firstName.trim() ||
      !formData.postName.trim() ||
      !formData.lastName.trim() ||
      !formData.gender ||
      !formData.weight.trim() ||
      !formData.temperature.trim() ||
      !formData.saturation.trim() ||
      !formData.phone.trim() ||
      !formData.address.trim() ||
      !formData.dateOfBirth
    ) {
      toast({
        variant: "destructive",
        title: "Champs manquants",
        description: "Veuillez remplir tous les 9 champs obligatoires de la fiche patient : Prénom, Postnom, Nom, Sexe, Poids, Température, S02, Télé, Adresse.",
      });
      return;
    }

    try {
      const weightNum = Number(formData.weight);
      const tempNum = Number(formData.temperature);
      const satNum = Number(formData.saturation);
      const tensionStr = normalizeBloodPressure(formData.tension);

      if (Number.isNaN(weightNum) || weightNum <= 0) {
        toast({ variant: "destructive", title: "Erreur", description: "Poids invalide" });
        return;
      }
      if (Number.isNaN(tempNum) || tempNum < 30 || tempNum > 45) {
        toast({ variant: "destructive", title: "Erreur", description: "La température doit être entre 30 et 45 °C" });
        return;
      }
      const tensionError = validateBloodPressure(tensionStr);
      if (tensionError) {
        toast({ variant: "destructive", title: "Erreur", description: tensionError });
        return;
      }
      if (Number.isNaN(satNum) || satNum < 0 || satNum > 100) {
        toast({ variant: "destructive", title: "Erreur", description: "La saturation S02 doit être un pourcentage entre 0 et 100" });
        return;
      }

      const created = await patientService.create({
        firstName: formData.firstName.trim(),
        postName: formData.postName.trim(),
        lastName: formData.lastName.trim(),
        email: `patient-${Date.now()}@patient.local`,
        phone: formData.phone.trim(),
        dateOfBirth: formData.dateOfBirth,
        gender: formData.gender,
        address: formData.address.trim(),
        weight: weightNum,
        temperature: tempNum,
        tension: tensionStr || undefined,
        saturation: satNum,
      });

      await receptionService.registerArrival({
        patientId: created.id,
        patientName: "",
        reason: formData.reason,
        priority: formData.priority,
        notes: formData.notes || undefined,
      });
      setIsDialogOpen(false);
      setFormData({
        firstName: "",
        postName: "",
        lastName: "",
        gender: "M",
        dateOfBirth: "",
        weight: "",
        temperature: "",
        tension: "",
        saturation: "",
        phone: "",
        address: "",
        reason: "",
        priority: "low",
        notes: "",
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

  const handleDoctorReassignment = async (id: string, doctorId: string) => {
    try {
      await receptionService.assignDoctor(id, doctorId);
      toast({ title: "Médecin mis à jour", description: "La demande reste dans la file de traitement." });
      await loadReception();
    } catch (error) {
      toast({ variant: "destructive", title: "Orientation impossible", description: apiMessage(error) });
    }
  };

  const query = searchQuery.trim().toLocaleLowerCase("fr");
  const filteredList = receptionList.filter((entry) => {
    const matchesQuery = !query
      || entry.patientName.toLocaleLowerCase("fr").includes(query)
      || entry.reason.toLocaleLowerCase("fr").includes(query)
      || entry.id.toLocaleLowerCase("fr").includes(query)
      || entry.patientId.toLocaleLowerCase("fr").includes(query)
      || entry.assignedDoctor?.toLocaleLowerCase("fr").includes(query)
      || entry.serviceName?.toLocaleLowerCase("fr").includes(query)
      || entry.consultationType?.toLocaleLowerCase("fr").includes(query);
    const matchesDoctor = doctorFilter === "all"
      || (doctorFilter === "unassigned" ? !entry.doctorId : entry.doctorId === doctorFilter);
    const matchesService = serviceFilter === "all" || entry.serviceName === serviceFilter;
    const matchesPriority = priorityFilter === "all" || entry.priority === priorityFilter;
    const matchesType = typeFilter === "all" || entry.consultationType === typeFilter;
    return matchesQuery
      && matchesDoctor
      && matchesService
      && matchesPriority
      && matchesType
      && (statusFilter === "all" || entry.status === statusFilter);
  }).sort((a, b) => {
    const aWaiting = a.status === "to_process" || a.status === "waiting";
    const bWaiting = b.status === "to_process" || b.status === "waiting";
    if (aWaiting && !bWaiting) return -1;
    if (!aWaiting && bWaiting) return 1;
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  });

  const toProcessCount = receptionList.filter((entry) => entry.status === "to_process").length;
  const waitingCount = receptionList.filter((entry) => entry.status === "waiting" || entry.status === "to_process").length;
  const inConsultationCount = receptionList.filter(r => r.status === "in_consultation").length;
  const assignedCount = receptionList.filter((entry) => Boolean(entry.doctorId) && entry.status !== "cancelled").length;
  const waitingPatients = receptionList
    .filter((entry) => entry.status === "waiting" || entry.status === "to_process")
    .sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
  const availableDoctors = doctors.filter((doctor) => Boolean(doctor.userId));
  const serviceOptions = Array.from(new Set(receptionList.map((entry) => entry.serviceName).filter((value): value is string => Boolean(value)))).sort();
  const groupedEntries = groupBy === "none"
    ? [{ label: "", entries: filteredList }]
    : Array.from(new Set(filteredList.map((entry) => {
      if (groupBy === "priority") return priorityConfig[entry.priority].label;
      if (groupBy === "doctor") return entry.assignedDoctor || "Non orienté";
      if (groupBy === "service") return entry.serviceName || "Service non renseigné";
      if (groupBy === "type") return entry.consultationType || "Arrivée sans demande";
      return statusConfig[entry.status].label;
    }))).map((label) => ({
      label,
      entries: filteredList.filter((entry) => (
        (groupBy === "priority" ? priorityConfig[entry.priority].label
          : groupBy === "doctor" ? entry.assignedDoctor || "Non orienté"
            : groupBy === "service" ? entry.serviceName || "Service non renseigné"
              : groupBy === "type" ? entry.consultationType || "Arrivée sans demande"
                : statusConfig[entry.status].label) === label
      )),
    }));
  const chartData = [
    { name: "À traiter", value: toProcessCount, color: "hsl(var(--info))" },
    { name: "En attente", value: receptionList.filter((entry) => entry.status === "waiting").length, color: "hsl(var(--warning))" },
    { name: "En cours", value: inConsultationCount, color: "hsl(var(--primary))" },
    { name: "Terminés", value: receptionList.filter((entry) => entry.status === "completed").length, color: "hsl(var(--success))" },
    { name: "Annulés", value: receptionList.filter((entry) => entry.status === "cancelled").length, color: "hsl(var(--muted-foreground))" },
  ];
  const todayArrivals = patients.filter((patient) => patient.createdAt.slice(0, 10) === todayIso()).length;
  const recentEntries = [...receptionList].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const statusOptions = [
    { value: "all", label: "Tous les statuts" },
    { value: "to_process", label: "À traiter" },
    { value: "waiting", label: "En attente" },
    { value: "in_consultation", label: "En cours" },
    { value: "completed", label: "Terminé" },
    { value: "cancelled", label: "Annulé" },
  ];
  const groupOptions = [
    { value: "none", label: "Sans regroupement" },
    { value: "status", label: "Par statut" },
    { value: "priority", label: "Par priorité" },
    { value: "doctor", label: "Par médecin" },
    { value: "service", label: "Par service" },
    { value: "type", label: "Par type de consultation" },
  ];
  const formatDate = (date: string) => {
    if (!date) return "—";
    const parsed = new Date(`${date.slice(0, 10)}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("fr-FR");
  };
  const linkedReceptionIds = new Set(consultations.map((item) => item.receptionEntryId).filter((id): id is string => Boolean(id)));
  const boardItems: ReceptionBoardItem[] = [
    ...receptionList
      .filter((entry) => entry.status !== "cancelled" && !linkedReceptionIds.has(entry.id))
      .map((entry) => {
        const column = receptionFallbackColumn(entry);
        return {
          key: `reception-${entry.id}`,
          patientId: entry.patientId,
          patientName: entry.patientName,
          reason: entry.consultationType || entry.reason,
          doctorName: entry.assignedDoctor || "Médecin à orienter",
          doctorId: entry.doctorId,
          detail: entry.source === "consultation_request"
            ? `${formatDate(entry.scheduledDate || "")} · ${entry.scheduledTime || "Heure non renseignée"}`
            : `Arrivée à ${entry.arrivalTime}`,
          column,
          statusLabel: consultationWorkflowStages.find((stage) => stage.value === column)?.label ?? "À traiter",
          priority: entry.priority,
          serviceName: entry.serviceName,
          consultationType: entry.consultationType,
          reception: entry,
        };
      }),
    ...consultations.map((consultation) => {
      const reception = receptionList.find((entry) => entry.id === consultation.receptionEntryId);
      const column = getConsultationWorkflowStage(consultation.status);
      return {
        key: `consultation-${consultation.id}`,
        patientId: consultation.patientId,
        patientName: consultation.patientName,
        reason: consultation.plainte?.trim() || reception?.consultationType || reception?.reason || "Consultation",
        doctorName: consultation.doctorName,
        doctorId: consultation.doctorId,
        detail: formatDate(consultation.date),
        column,
        statusLabel: consultationWorkflowStages.find((stage) => stage.value === column)?.label ?? "En cours",
        priority: reception?.priority,
        serviceName: reception?.serviceName,
        consultationType: reception?.consultationType,
        reception,
      };
    }),
  ];
  const filteredBoardItems = boardItems.filter((item) => {
    const matchesQuery = !query
      || item.patientName.toLocaleLowerCase("fr").includes(query)
      || item.reason.toLocaleLowerCase("fr").includes(query)
      || item.doctorName.toLocaleLowerCase("fr").includes(query)
      || item.patientId.toLocaleLowerCase("fr").includes(query)
      || item.serviceName?.toLocaleLowerCase("fr").includes(query)
      || item.consultationType?.toLocaleLowerCase("fr").includes(query);
    const matchesDoctor = doctorFilter === "all"
      || (doctorFilter === "unassigned" ? !item.doctorId : item.doctorId === doctorFilter);
    const matchesService = serviceFilter === "all" || item.serviceName === serviceFilter;
    const matchesPriority = priorityFilter === "all" || item.priority === priorityFilter;
    const matchesType = typeFilter === "all" || item.consultationType === typeFilter;
    const matchesStatus = statusFilter === "all"
      || (statusFilter === "to_process" || statusFilter === "waiting" ? item.column === "todo" : false)
      || (statusFilter === "in_consultation" ? item.column === "in_progress" || item.column === "treatment_review" : false)
      || (statusFilter === "completed" ? item.column === "completed" : false);
    return matchesQuery && matchesDoctor && matchesService && matchesPriority && matchesType && matchesStatus;
  });
  const queueColumns = [
    { id: "todo", title: "À traiter", items: filteredBoardItems.filter((item) => item.column === "todo") },
    { id: "in_progress", title: "En cours", items: filteredBoardItems.filter((item) => item.column === "in_progress") },
    { id: "treatment_review", title: "En revue", items: filteredBoardItems.filter((item) => item.column === "treatment_review") },
    { id: "completed", title: "Terminé", items: filteredBoardItems.filter((item) => item.column === "completed") },
  ];
  const renderQueueActions = (entry: Reception) => {
    if (entry.source === "consultation_request") {
      return (
        <div className="flex flex-wrap items-center gap-2" onClick={(event) => event.stopPropagation()}>
          <Select value={entry.doctorId || ""} onValueChange={(doctorId) => void handleDoctorReassignment(entry.id, doctorId)}>
            <SelectTrigger className="h-8 w-auto text-xs">
              <span className="flex items-center">Réorienter <ArrowRight className="ml-1 h-3.5 w-3.5" /></span>
            </SelectTrigger>
            <SelectContent>
              {availableDoctors.map((doctor) => (
                <SelectItem key={doctor.id} value={doctor.id}>Dr. {doctor.firstName} {doctor.lastName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {entry.status === "to_process" && (
            <Button variant="outline" size="sm" onClick={() => handleStatusChange(entry.id, "waiting")}>Mettre en attente</Button>
          )}
          {entry.status === "waiting" && (
            <Button variant="outline" size="sm" onClick={() => handleStatusChange(entry.id, "to_process")}>À traiter</Button>
          )}
        </div>
      );
    }
    return (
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
        {canCompleteConsultation && entry.status === "in_consultation" && (
          <Button variant="outline" size="sm" onClick={() => handleStatusChange(entry.id, "completed")}>
            <CheckCircle className="mr-1 h-4 w-4" />Terminer
          </Button>
        )}
      </div>
    );
  };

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
          <Button variant="outline" onClick={() => { setConsultationRequest(emptyConsultationRequest()); setIsConsultationRequestOpen(true); }}>
            Nouvelle consultation
          </Button>
          <Button variant="hero" onClick={() => setIsDialogOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" />Enregistrer un patient
          </Button>
        </div>
      )}
      >
      <Dialog open={isConsultationRequestOpen} onOpenChange={setIsConsultationRequestOpen}>
        <DialogContent
          className="flex h-[min(90dvh,48rem)] max-h-[90dvh] max-w-lg flex-col gap-0 overflow-hidden p-0 sm:p-0"
          onEscapeKeyDown={(event) => { if (isSavingConsultationRequest) event.preventDefault(); }}
          onPointerDownOutside={(event) => { if (isSavingConsultationRequest) event.preventDefault(); }}
        >
          <DialogHeader className="border-b px-5 py-4">
            <div className="flex items-center gap-3 pr-6">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <CalendarPlus className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle>Nouvelle consultation</DialogTitle>
                <DialogDescription className="mt-1">Enregistrez une demande et transmettez-la au médecin responsable.</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <fieldset disabled={isSavingConsultationRequest} className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
            <StaffSchedulingFields
              mode="consultation-request"
              value={consultationRequest}
              patients={Array.from(new Map([...patients, ...searchedPatients].map((patient) => [patient.id, patient])).values())}
              doctors={availableDoctors}
              onChange={handleConsultationRequestChange}
              onPatientSearch={searchRequestPatients}
              disabled={isSavingConsultationRequest}
            />
          </fieldset>
          <div className="shrink-0 border-t bg-background px-5 py-4">
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setIsConsultationRequestOpen(false)} disabled={isSavingConsultationRequest}>
                Annuler
              </Button>
              <Button
                className="flex-1"
                variant="hero"
                type="button"
                aria-busy={isSavingConsultationRequest}
                onClick={() => void submitConsultationRequest()}
                disabled={isSavingConsultationRequest}
              >
                {isSavingConsultationRequest ? "Transmission..." : "Créer la demande"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {view === "patients" ? <Patients /> : view === "consultations" ? <Consultations /> : <>
      {(view === "list" || view === "board") && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Select value={doctorFilter} onValueChange={setDoctorFilter}>
            <SelectTrigger><SelectValue placeholder="Tous les médecins" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les médecins</SelectItem>
              <SelectItem value="unassigned">Non orienté</SelectItem>
              {doctors.map((doctor) => <SelectItem key={doctor.id} value={doctor.id}>Dr. {doctor.firstName} {doctor.lastName}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={serviceFilter} onValueChange={setServiceFilter}>
            <SelectTrigger><SelectValue placeholder="Tous les services" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les services</SelectItem>
              {serviceOptions.map((service) => <SelectItem key={service} value={service}>{service}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger><SelectValue placeholder="Toutes les priorités" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les priorités</SelectItem>
              {Object.entries(priorityConfig).map(([priority, config]) => <SelectItem key={priority} value={priority}>{config.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger><SelectValue placeholder="Tous les types" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les types</SelectItem>
              {CONSULTATION_REQUEST_TYPES.map((type) => <SelectItem key={type} value={type}>{type}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Enregistrer un nouveau patient</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-2">
                      <Label>Prénom *</Label>
                      <Input value={formData.firstName} onChange={(e) => handleChange("firstName", e.target.value)} placeholder="Prénom" />
                    </div>
                    <div className="space-y-2">
                      <Label>Postnom *</Label>
                      <Input value={formData.postName} onChange={(e) => handleChange("postName", e.target.value)} placeholder="Postnom" />
                    </div>
                    <div className="space-y-2">
                      <Label>Nom *</Label>
                      <Input value={formData.lastName} onChange={(e) => handleChange("lastName", e.target.value)} placeholder="Nom" />
                    </div>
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

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Télé *</Label>
                      <Input type="tel" value={formData.phone} onChange={(e) => handleChange("phone", e.target.value)} placeholder="06XXXXXXXX" />
                    </div>
                    <div className="space-y-2">
                      <Label>Adress *</Label>
                      <Input value={formData.address} onChange={(e) => handleChange("address", e.target.value)} placeholder="Adresse" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-2">
                      <Label>Poids (kg) *</Label>
                      <Input type="number" step="0.1" value={formData.weight} onChange={(e) => handleChange("weight", e.target.value)} placeholder="70" />
                    </div>
                    <div className="space-y-2">
                      <Label>Temp. (°C) *</Label>
                      <Input type="number" step="0.1" value={formData.temperature} onChange={(e) => handleChange("temperature", e.target.value)} placeholder="37" />
                    </div>
                    <div className="space-y-2">
                      <Label>S02 (%) *</Label>
                      <Input type="number" value={formData.saturation} onChange={(e) => handleChange("saturation", e.target.value)} placeholder="98" />
                    </div>
                  </div>
                  <BloodPressureField id="reception-tension" value={formData.tension} onChange={(value) => handleChange("tension", value)} />
              </div>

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
              { label: "Consultations à programmer", value: appointments.filter((appointment) => appointment.status === "pending").length + toProcessCount, icon: Calendar, tone: "text-info bg-info/10" },
              { label: "Patients en attente", value: waitingCount, icon: Clock, tone: "text-warning bg-warning/10" },
              { label: "Patients orientés vers un médecin", value: assignedCount, icon: Stethoscope, tone: "text-success bg-success/10" },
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
                    <span className="min-w-0"><span className="block truncate font-medium">{entry.patientName}</span><span className="block truncate text-xs text-muted-foreground">{entry.source === "consultation_request" ? `${formatDate(entry.scheduledDate || "")} · ${entry.scheduledTime || ""} · ${entry.consultationType || entry.reason}` : `${entry.arrivalTime} · ${entry.reason}`}</span></span>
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
                  <div className="min-w-0"><p className="truncate font-medium">{entry.patientName}</p><p className="truncate text-sm text-muted-foreground">{entry.source === "consultation_request" ? `${entry.consultationType || entry.reason} · ${formatDate(entry.scheduledDate || "")} à ${entry.scheduledTime || ""}` : `${entry.arrivalTime} · ${entry.reason}`}</p></div>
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
          getKey={(item) => item.key}
          renderCard={(item) => {
            const stage = consultationWorkflowStages.find((workflowStage) => workflowStage.value === item.column);
            return (
              <Card
                className={`cursor-pointer p-4 transition-shadow hover:shadow-md ${item.priority === "urgent" && item.column === "todo" ? "border-destructive/40 bg-destructive/5" : ""}`}
                onClick={() => navigate(`/dashboard/patients/${item.patientId}`)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{item.patientName}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Dossier · {item.patientId.slice(-8).toUpperCase()}</p>
                  </div>
                  <Badge variant="outline" className={stage?.className}>{item.statusLabel}</Badge>
                </div>
                <p className="mt-3 line-clamp-2 text-sm text-foreground/80">{item.reason}</p>
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <p>{item.detail}</p>
                  <p>{item.doctorName}</p>
                  {item.serviceName && <p>{item.serviceName}</p>}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  {item.priority ? <Badge variant="outline" className={priorityConfig[item.priority].color}>{priorityConfig[item.priority].label}</Badge> : <span />}
                  {user?.role !== "RECEPTIONIST" && item.reception && item.key.startsWith("reception-") && renderQueueActions(item.reception)}
                </div>
              </Card>
            );
          }}
        />
      )}

      {view === "list" && (
        <WorkspaceTable
          columns={[
            { label: "Référence" },
            { label: "Patient" },
            { label: "Dossier" },
            { label: "Type / Motif" },
            { label: "Date et heure" },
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
                entry.source === "consultation_request" ? entry.id.slice(-8).toUpperCase() : "—",
                <span className="font-medium">{entry.patientName}</span>,
                entry.patientId.slice(-8).toUpperCase(),
                entry.consultationType || entry.reason,
                entry.source === "consultation_request" ? `${formatDate(entry.scheduledDate || "")} · ${entry.scheduledTime || ""}` : entry.arrivalTime,
                <span>{entry.assignedDoctor || "À orienter"}{entry.serviceName ? <span className="block text-xs text-muted-foreground">{entry.serviceName}</span> : null}</span>,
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
