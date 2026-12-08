import { useRef, useState } from "react";
import { Camera, User, Mail, Phone, Lock, Save, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { roleLabels } from "@/lib/roles";
import { PushSettings } from "@/components/pwa/PushSettings";
import { isEmail } from "@/lib/formChecks";

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Choisissez un fichier image"));
      return;
    }
    if (file.size > 1_500_000) {
      reject(new Error("L’image doit faire moins de 1,5 Mo"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Image illisible"));
    reader.readAsDataURL(file);
  });
}

export default function Profile() {
  const { toast } = useToast();
  const { user, updateProfile, changePassword } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [profileData, setProfileData] = useState({
    firstName: user?.firstName || "",
    lastName: user?.lastName || "",
    email: user?.email || "",
    phone: user?.phone || "",
    avatar: user?.avatar || "",
  });
  const [avatarPreview, setAvatarPreview] = useState(user?.avatar || "");
  const [avatarDirty, setAvatarDirty] = useState(false);

  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });

  const [isUpdating, setIsUpdating] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const profileLock = useRef(false);
  const passwordLock = useRef(false);

  const handleProfileChange = (field: string, value: string) => {
    setProfileData((prev) => ({ ...prev, [field]: value }));
  };

  const handlePasswordChange = (field: string, value: string) => {
    setPasswordData((prev) => ({ ...prev, [field]: value }));
  };

  const handleAvatarPick = async (file: File) => {
    try {
      const dataUrl = await readImage(file);
      setAvatarPreview(dataUrl);
      setProfileData((prev) => ({ ...prev, avatar: dataUrl }));
      setAvatarDirty(true);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Photo invalide",
        description: error instanceof Error ? error.message : "Impossible de lire l’image",
      });
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileData.firstName.trim() || !profileData.lastName.trim()) {
      toast({ variant: "destructive", title: "Identité requise", description: "Le prénom et le nom sont obligatoires." });
      return;
    }
    if (!isEmail(profileData.email)) {
      toast({ variant: "destructive", title: "Email invalide", description: "Indiquez une adresse e-mail complète." });
      return;
    }
    if (profileData.phone.trim() && (profileData.phone.trim().length < 6 || profileData.phone.trim().length > 30)) {
      toast({ variant: "destructive", title: "Téléphone invalide", description: "Le numéro doit contenir entre 6 et 30 caractères." });
      return;
    }
    if (profileLock.current) return;
    profileLock.current = true;
    setIsUpdating(true);

    try {
      const result = await updateProfile({
        firstName: profileData.firstName,
        lastName: profileData.lastName,
        email: profileData.email,
        phone: profileData.phone,
        ...(avatarDirty && profileData.avatar ? { avatar: profileData.avatar } : {}),
      });

      if (result.success) {
        setAvatarDirty(false);
        if (result.user?.avatar) {
          setAvatarPreview(result.user.avatar);
          setProfileData((prev) => ({ ...prev, avatar: result.user?.avatar || prev.avatar }));
        }
      }

      toast({
        variant: result.success ? "default" : "destructive",
        title: result.success ? "Profil mis à jour" : "Erreur",
        description: result.message,
      });
    } finally {
      profileLock.current = false;
      setIsUpdating(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Les nouveaux mots de passe ne correspondent pas",
      });
      return;
    }

    if (passwordData.newPassword.length < 8) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Le mot de passe doit contenir au moins 8 caractères",
      });
      return;
    }

    if (passwordLock.current) return;
    passwordLock.current = true;
    setIsChangingPassword(true);

    try {
      const result = await changePassword(passwordData.currentPassword, passwordData.newPassword);

      toast({
        variant: result.success ? "default" : "destructive",
        title: result.success ? "Mot de passe modifié" : "Erreur",
        description: result.message,
      });

      if (result.success) {
        setPasswordData({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
      }
    } finally {
      passwordLock.current = false;
      setIsChangingPassword(false);
    }
  };

  const displayAvatar = avatarPreview || user?.avatar;
  const initials = `${user?.firstName?.[0] || ""}${user?.lastName?.[0] || ""}`;

  return (
    <div className="space-y-6">
      <div className="animate-fade-in">
        <h1 className="text-3xl font-bold text-foreground">Mon Profil</h1>
        <p className="mt-1 text-muted-foreground">
          Gérez vos informations personnelles et vos paramètres
        </p>
      </div>

      <PushSettings />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6 animate-slide-up" style={{ animationDelay: "100ms" }}>
          <div className="mb-6 flex items-center gap-4">
            <div className="relative">
              {displayAvatar ? (
                <img
                  src={displayAvatar}
                  alt=""
                  className="h-20 w-20 rounded-full object-cover ring-2 ring-primary/20"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary text-2xl font-bold text-primary-foreground">
                  {initials}
                </div>
              )}
              <button
                type="button"
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border bg-background text-primary shadow-sm hover:bg-muted"
                aria-label="Changer la photo de profil"
                onClick={() => fileInputRef.current?.click()}
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleAvatarPick(file);
                  event.target.value = "";
                }}
              />
            </div>
            <div>
              <h2 className="text-xl font-semibold">{user?.firstName} {user?.lastName}</h2>
              <p className="text-muted-foreground">{user ? roleLabels[user.role] : ""}</p>
              <p className="mt-1 text-xs text-muted-foreground">JPG ou PNG · 1,5 Mo maximum</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => fileInputRef.current?.click()}
              >
                Changer la photo
              </Button>
            </div>
          </div>

          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="firstName" className="flex items-center gap-2">
                  <User className="h-4 w-4 text-primary" />
                  Prénom
                </Label>
                <Input
                  id="firstName"
                  required
                  maxLength={80}
                  value={profileData.firstName}
                  onChange={(e) => handleProfileChange("firstName", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Nom</Label>
                <Input
                  id="lastName"
                  required
                  maxLength={80}
                  value={profileData.lastName}
                  onChange={(e) => handleProfileChange("lastName", e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="email" className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-primary" />
                Email
              </Label>
              <Input
                id="email"
                type="email"
                required
                maxLength={160}
                value={profileData.email}
                onChange={(e) => handleProfileChange("email", e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone" className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-primary" />
                Téléphone
              </Label>
              <Input
                id="phone"
                type="tel"
                maxLength={30}
                value={profileData.phone}
                onChange={(e) => handleProfileChange("phone", e.target.value)}
              />
            </div>

            <Button type="submit" variant="hero" disabled={isUpdating}>
              {isUpdating ? "Enregistrement..." : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Enregistrer les modifications
                </>
              )}
            </Button>
          </form>
        </Card>

        <Card className="p-6 animate-slide-up" style={{ animationDelay: "200ms" }}>
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
              <Lock className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h2 className="text-xl font-semibold">Changer le mot de passe</h2>
              <p className="text-sm text-muted-foreground">Sécurisez votre compte</p>
            </div>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="currentPassword">Mot de passe actuel</Label>
              <div className="relative">
                <Input
                  id="currentPassword"
                  type={showPasswords.current ? "text" : "password"}
                  value={passwordData.currentPassword}
                  onChange={(e) => handlePasswordChange("currentPassword", e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => ({ ...prev, current: !prev.current }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPasswords.current ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label htmlFor="newPassword">Nouveau mot de passe</Label>
              <div className="relative">
                <Input
                  id="newPassword"
                  type={showPasswords.new ? "text" : "password"}
                  value={passwordData.newPassword}
                  onChange={(e) => handlePasswordChange("newPassword", e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => ({ ...prev, new: !prev.new }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPasswords.new ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirmer le nouveau mot de passe</Label>
              <div className="relative">
                <Input
                  id="confirmPassword"
                  type={showPasswords.confirm ? "text" : "password"}
                  value={passwordData.confirmPassword}
                  onChange={(e) => handlePasswordChange("confirmPassword", e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => ({ ...prev, confirm: !prev.confirm }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPasswords.confirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" variant="outline" className="w-full" disabled={isChangingPassword}>
              {isChangingPassword ? "Modification..." : "Modifier le mot de passe"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
