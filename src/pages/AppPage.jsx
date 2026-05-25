import { useState, useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import Navbar from "../components/shared/Navbar";
import LoadingScreen from "../components/shared/LoadingScreen";
import AuthPage from "./AuthPage";
import DashboardPeserta from "../components/quiz/DashboardPeserta";
import QuizPage from "../components/quiz/QuizPage";
import GuruDashboard from "../components/guru/GuruDashboard";
import AdminDashboard from "../components/admin/AdminDashboard";
import PengawasDashboard from "../components/pengawas/PengawasDashboard";

export default function AppPage() {
  const { user, profile, loading } = useAuth();
  const toast = useToast();

  const [quizRoom, setQuizRoom] = useState(null);
  const [examDone, setExamDone] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    const match = hash.match(/room=([A-Z0-9]+)/i);
    if (match && profile?.role === "peserta") {
      const code = match[1].toUpperCase();
      toast(`Kode room ${code} terdeteksi dari link!`, "info");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [profile]);

  if (loading) return <LoadingScreen />;
  if (!user || !profile) return <AuthPage />;

  // 2. Tangani kasus edge-case: User berhasil login, tapi data di tabel "profiles" hilang/gagal terbuat
  if (user && !profile) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          background: "#f0f2f5",
        }}
      >
        <h2 style={{ color: "#d32f2f", marginBottom: "8px" }}>
          Profil Tidak Ditemukan
        </h2>
        <p style={{ color: "#555" }}>
          Akun Anda berhasil login, namun data profil korup atau belum terbuat
          di database.
        </p>
        <p style={{ fontSize: "12px", color: "#999", marginBottom: "24px" }}>
          User ID: {user.id}
        </p>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: "10px 20px",
            background: "#1976d2",
            color: "#fff",
            borderRadius: "8px",
            border: "none",
            cursor: "pointer",
          }}
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  const role = profile.role;

  function handleJoinRoom(room) {
    setQuizRoom(room);
    setExamDone(false);
  }

  function handleFinishQuiz(result) {
    if (result && role === "peserta") {
      try {
        const audio = new Audio("/submit.mp3");
        audio.play().catch(() => {});
      } catch (_) {}
      setExamDone(true);
    }
    setQuizRoom(null);
  }

  // ── Peserta ───────────────────────────────────────────────
  if (role === "peserta") {
    if (quizRoom) {
      return <QuizPage room={quizRoom} onFinish={handleFinishQuiz} />;
    }
    return (
      <>
        <Navbar />
        <DashboardPeserta
          onJoinRoom={handleJoinRoom}
          examDone={examDone}
          onDismissDone={() => setExamDone(false)}
        />
      </>
    );
  }

  // ── Guru ──────────────────────────────────────────────────
  if (role === "guru") {
    if (quizRoom)
      return <QuizPage room={quizRoom} onFinish={handleFinishQuiz} />;
    return (
      <>
        <Navbar />
        <GuruDashboard />
      </>
    );
  }

  // ── Admin ─────────────────────────────────────────────────
  if (role === "admin") {
    return (
      <>
        <Navbar />
        <AdminDashboard />
      </>
    );
  }

  // ── Pengawas ──────────────────────────────────────────────
  if (role === "pengawas") {
    return (
      <>
        <Navbar />
        <PengawasDashboard />
      </>
    );
  }

  return (
    <>
      <Navbar />
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-txt2">Role tidak dikenali: {role}</p>
      </div>
    </>
  );
}
