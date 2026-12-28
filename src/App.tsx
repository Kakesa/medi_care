import { PwaChrome } from "@/components/pwa/PwaChrome";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Routes, Route, useLocation, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "./contexts/AuthContext";
import { NotificationProvider } from "./contexts/NotificationContext";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Dashboard from "./pages/Dashboard";
import Personnel from "./pages/Personnel";
import Patients from "./pages/Patients";
import PatientDossier from "./pages/PatientDossier";
import Appointments from "./pages/Appointments";
import Consultations from "./pages/Consultations";
import Reception from "./pages/Reception";
import Examinations from "./pages/Examinations";
import Pharmacy from "./pages/Pharmacy";
import Billing from "./pages/Billing";
import Surgery from "./pages/Surgery";
import Accounting from "./pages/Accounting";
import BedManagement from "./pages/BedManagement";
import Profile from "./pages/Profile";
import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Register from "./pages/Register";
import Hospitals from "./pages/Hospitals";
import HospitalDetail from "./pages/HospitalDetail";
import HospitalSignup from "./pages/HospitalSignup";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import PatientAppointments from "./pages/patient/PatientAppointments";
import PatientExams from "./pages/patient/PatientExams";
import PatientInvoices from "./pages/patient/PatientInvoices";
import PatientOrdonnances from "./pages/patient/PatientOrdonnances";
import PatientTreatments from "./pages/patient/PatientTreatments";
import LabSupervision from "./pages/laboratory/LabSupervision";
import LabConsumables from "./pages/laboratory/LabConsumables";
import ClinicalPrescriptions from "./pages/laboratory/ClinicalPrescriptions";
import PharmacyDesk from "./pages/laboratory/PharmacyDesk";
import NursingCare from "./pages/NursingCare";
import NurseShifts from "./pages/NurseShifts";
import { DashboardLayout } from "./components/layout/DashboardLayout";
import { WorkBadgeProvider } from "./contexts/WorkBadgeContext";
import { RequireRole } from "./components/auth/RequireRole";
import { useAuth } from "./contexts/AuthContext";

const queryClient = new QueryClient();

function SessionGuard() {
  const navigate = useNavigate();

  useEffect(() => {
    const onExpired = () => navigate("/login", { replace: true });
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, [navigate]);

  return null;
}

function ConsultationsRoute() {
  const { user } = useAuth();
  const location = useLocation();
  if (user?.role === "DOCTOR") {
    return (
      <Navigate
        to="/dashboard"
        replace
        state={{ ...(typeof location.state === "object" && location.state ? location.state : {}), workspaceView: "consultations" }}
      />
    );
  }
  return <Consultations />;
}

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <NotificationProvider>
          <TooltipProvider>
          <Toaster />
          <Sonner />
          <PwaChrome />
          <BrowserRouter future={{ v7_relativeSplatPath: true }}>
            <SessionGuard />
            <WorkBadgeProvider>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/register" element={<Register />} />
              <Route path="/inscription-centre" element={<HospitalSignup />} />
              <Route path="/confidentialite" element={<PrivacyPolicy />} />
              <Route path="/dashboard" element={<DashboardLayout />}>
                <Route index element={<Dashboard />} />
                <Route path="hospitals" element={<RequireRole roles={["SUPERADMIN"]}><Hospitals /></RequireRole>} />
                <Route path="hospitals/:hospitalId" element={<RequireRole roles={["SUPERADMIN"]}><HospitalDetail /></RequireRole>} />
                <Route path="personnel" element={<RequireRole roles={["HOSPITAL_ADMIN"]}><Personnel /></RequireRole>} />
                <Route path="patients" element={<RequireRole roles={["HOSPITAL_ADMIN", "DOCTOR", "RECEPTIONIST", "NURSE"]}><Patients /></RequireRole>} />
                <Route path="patients/:patientId" element={<RequireRole roles={["HOSPITAL_ADMIN", "DOCTOR", "RECEPTIONIST", "NURSE"]}><PatientDossier /></RequireRole>} />
                <Route path="appointments" element={<RequireRole roles={["HOSPITAL_ADMIN", "DOCTOR", "RECEPTIONIST"]}><Appointments /></RequireRole>} />
                <Route path="consultations" element={<RequireRole roles={["HOSPITAL_ADMIN", "DOCTOR", "NURSE", "RECEPTIONIST"]}><ConsultationsRoute /></RequireRole>} />
                <Route path="nursing" element={<RequireRole roles={["HOSPITAL_ADMIN", "DOCTOR", "NURSE"]}><NursingCare /></RequireRole>} />
                <Route path="gardes" element={<RequireRole roles={["HOSPITAL_ADMIN"]}><NurseShifts /></RequireRole>} />
                <Route path="reception" element={<RequireRole roles={["HOSPITAL_ADMIN", "RECEPTIONIST"]}><Reception /></RequireRole>} />
                <Route path="examinations" element={<RequireRole roles={["HOSPITAL_ADMIN", "ACCOUNTANT", "RECEPTIONIST", "DOCTOR"]}><Examinations /></RequireRole>} />
                <Route path="pharmacy" element={<RequireRole roles={["HOSPITAL_ADMIN", "PHARMACIST"]}><Pharmacy /></RequireRole>} />
                <Route path="pharmacy/:section" element={<RequireRole roles={["HOSPITAL_ADMIN", "PHARMACIST"]}><Pharmacy /></RequireRole>} />
                <Route path="surgery" element={<RequireRole roles={["HOSPITAL_ADMIN", "ACCOUNTANT", "DOCTOR"]}><Surgery /></RequireRole>} />
                <Route path="billing" element={<RequireRole roles={["HOSPITAL_ADMIN", "ACCOUNTANT", "RECEPTIONIST"]}><Billing /></RequireRole>} />
                <Route path="accounting" element={<RequireRole roles={["HOSPITAL_ADMIN", "ACCOUNTANT", "RECEPTIONIST"]}><Accounting /></RequireRole>} />
                <Route path="beds" element={<RequireRole roles={["HOSPITAL_ADMIN", "RECEPTIONIST"]}><BedManagement /></RequireRole>} />
                <Route path="rendez-vous" element={<RequireRole roles={["PATIENT"]}><PatientAppointments /></RequireRole>} />
                <Route path="examen" element={<RequireRole roles={["PATIENT"]}><PatientExams /></RequireRole>} />
                <Route path="facture" element={<RequireRole roles={["PATIENT"]}><PatientInvoices /></RequireRole>} />
                <Route path="mes-ordonnances" element={<RequireRole roles={["PATIENT"]}><PatientOrdonnances /></RequireRole>} />
                <Route path="traitements" element={<RequireRole roles={["PATIENT"]}><PatientTreatments /></RequireRole>} />
                <Route path="laboratoire" element={<Navigate to="/dashboard" replace />} />
                <Route path="supervision-lab" element={<RequireRole roles={["HOSPITAL_ADMIN"]}><LabSupervision /></RequireRole>} />
                <Route path="lab-consommables" element={<RequireRole roles={["HOSPITAL_ADMIN", "LABORANTIN"]}><LabConsumables /></RequireRole>} />
                <Route path="demandes-lab" element={<Navigate to="/dashboard/examinations" replace />} />
                <Route path="ordonnances" element={<RequireRole roles={["DOCTOR", "HOSPITAL_ADMIN"]}><ClinicalPrescriptions /></RequireRole>} />
                <Route path="pharmacie-ordonnances" element={<RequireRole roles={["PHARMACIST"]}><PharmacyDesk /></RequireRole>} />
                <Route path="profile" element={<Profile />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
            </WorkBadgeProvider>
          </BrowserRouter>
          </TooltipProvider>
        </NotificationProvider>
      </AuthProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
