import { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { useNavigate } from "react-router-dom";
import DashboardPeserta from "../components/quiz/DashboardPeserta";
import AdminDashboard from "../components/admin/AdminDashboard";
import GuruDashboard from "../components/guru/GuruDashboard";

function PasswordField({ value, onChange }) {
  const [show, setShow] = useState(false);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        borderBottom: "1.5px solid #e0e0e0",
        paddingBottom: 10,
        gap: 10,
      }}
    >
      <span
        className="material-symbols-rounded"
        style={{ fontSize: 22, color: "#9e9e9e" }}
      >
        lock
      </span>
      <input
        type={show ? "text" : "password"}
        placeholder="Password"
        value={value}
        onChange={onChange}
        required
        style={{
          flex: 1,
          border: "none",
          outline: "none",
          fontSize: 15,
          background: "transparent",
          color: "#333",
          fontFamily: "inherit",
        }}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        style={{
          background: "none",
          border: "none",
          cursor: "pointer",
          padding: 2,
          display: "flex",
          alignItems: "center",
        }}
      >
        <span
          className="material-symbols-rounded"
          style={{ fontSize: 20, color: "#9e9e9e" }}
        >
          {show ? "visibility_off" : "visibility"}
        </span>
      </button>
    </div>
  );
}

export default function AuthPage() {
  const [identifier, setIdentifier] = useState(""); // username atau email
  const [pass, setPass] = useState("");
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const isEmail = identifier.includes("@");

  async function handleSubmit(e) {
    e.preventDefault();
    if (!identifier.trim()) {
      toast("Username tidak boleh kosong", "error");
      return;
    }
    setLoading(true);
    try {
      await signIn(identifier.trim(), pass);
      toast("Selamat datang!", "success");
      navigate("/");
    } catch (err) {
      toast(err.message || "Username atau password salah", "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "#f0f2f5",
        fontFamily: "'Segoe UI', system-ui, sans-serif",
      }}
    >
      {/* Top blue banner */}
      <div
        style={{
          background:
            "linear-gradient(135deg, #1565c0 0%, #1976d2 60%, #42a5f5 100%)",
          padding: "36px 20px 80px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -40,
            left: -40,
            width: 180,
            height: 180,
            background: "rgba(255,255,255,0.06)",
            borderRadius: "50%",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 20,
            right: -30,
            width: 120,
            height: 120,
            background: "rgba(255,255,255,0.06)",
            borderRadius: "50%",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: -20,
            left: 60,
            width: 80,
            height: 80,
            background: "rgba(255,255,255,0.05)",
            borderRadius: "50%",
          }}
        />

        <div
          style={{ display: "flex", alignItems: "center", gap: 16, zIndex: 1 }}
        >
          <img
            src="/smantas.png"
            alt="Logo"
            style={{
              width: 64,
              height: 64,
              objectFit: "contain",
              filter: "drop-shadow(0 2px 8px rgba(0,0,0,0.25))",
            }}
          />
          <div>
            <p
              style={{
                color: "#fff",
                fontWeight: 800,
                fontSize: 22,
                margin: 0,
                letterSpacing: 1,
                lineHeight: 1.2,
              }}
            >
              SMAN 13 PONTIANAK
            </p>
            <p
              style={{
                color: "rgba(255,255,255,0.8)",
                fontSize: 13,
                margin: "3px 0 0",
                letterSpacing: 2,
              }}
            >
              ARVORQUEST
            </p>
          </div>
        </div>
      </div>

      {/* Card */}
      <div
        style={{
          margin: "-48px auto 0",
          width: "100%",
          maxWidth: 440,
          padding: "0 16px 32px",
          zIndex: 2,
        }}
      >
        <div
          style={{
            background: "#fff",
            borderRadius: 12,
            padding: "32px 28px",
            boxShadow: "0 8px 32px rgba(0,0,0,0.12)",
          }}
        >
          <h2
            style={{
              margin: "0 0 4px",
              fontSize: 22,
              fontWeight: 700,
              color: "#212121",
            }}
          >
            Selamat Datang
          </h2>
          <p style={{ margin: "0 0 28px", fontSize: 13, color: "#9e9e9e" }}>
            Masuk menggunakan nama lengkap dan password
          </p>

          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: 22 }}
          >
            {/* Nama Lengkap / Email field */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                borderBottom: "1.5px solid #e0e0e0",
                paddingBottom: 10,
                gap: 10,
              }}
            >
              <span
                className="material-symbols-rounded"
                style={{ fontSize: 22, color: "#9e9e9e" }}
              >
                {isEmail ? "alternate_email" : "person"}
              </span>
              <input
                type="text"
                placeholder="Nama Lengkap"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                autoComplete="name"
                autoCapitalize="none"
                autoCorrect="off"
                style={{
                  flex: 1,
                  border: "none",
                  outline: "none",
                  fontSize: 15,
                  background: "transparent",
                  color: "#333",
                  fontFamily: "inherit",
                }}
              />
            </div>

            <PasswordField
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />

            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: 4,
                padding: "14px",
                borderRadius: 50,
                border: "none",
                background: loading ? "#90caf9" : "#1976d2",
                color: "#fff",
                fontWeight: 700,
                fontSize: 16,
                cursor: loading ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                letterSpacing: 0.5,
                transition: "background 0.2s",
                fontFamily: "inherit",
                boxShadow: loading
                  ? "none"
                  : "0 4px 12px rgba(25,118,210,0.35)",
              }}
            >
              {loading ? (
                <>
                  <div
                    style={{
                      width: 18,
                      height: 18,
                      border: "3px solid rgba(255,255,255,0.4)",
                      borderTopColor: "#fff",
                      borderRadius: "50%",
                      animation: "spin .7s linear infinite",
                    }}
                  />{" "}
                  Memproses...
                </>
              ) : (
                <>
                  <span
                    className="material-symbols-rounded"
                    style={{ fontSize: 20 }}
                  >
                    login
                  </span>
                  Masuk
                </>
              )}
            </button>
          </form>
        </div>

        <p
          style={{
            textAlign: "center",
            marginTop: 20,
            fontSize: 11,
            color: "#bdbdbd",
          }}
        >
          ArvorQuest CBT v2.0 — SMAN 13 PONTIANAK
        </p>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        input::placeholder { color: #bdbdbd; }
      `}</style>
    </div>

    // <DashboardPeserta />
    // <AdminDashboard />
    // <GuruDashboard />
  );
}
