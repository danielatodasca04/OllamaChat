import React, { useState } from "react";
import "./App.css"; 

export default function LoginSignup({ onAuthSuccess, setToken }) {
  const [isLogin, setIsLogin] = useState(true);
  const [formData, setFormData] = useState({ username: "", password: "", email: "" });
  const [error, setError] = useState(null);

  const handleChange = (e) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
  e.preventDefault();
  setError(null);
      console.log('Form data trimisă:', formData);
  const url = isLogin ? "http://localhost:3003/login" : "http://localhost:3003/signup";

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formData),
    });

    const data = await response.json();

    if (!response.ok) {
      setError(data.error || "Eroare la autentificare");

      return;
    }

    if (isLogin) {
      localStorage.setItem("token", data.token);
      localStorage.setItem("userId", data.userId);  
      setToken(data.token);
      onAuthSuccess(data.token, data.userId); 
    } else {
      alert("Cont creat cu succes! Acum te poți loga.");
      setIsLogin(true);
      setFormData({ username: "", password: "", email: "" });
    }
  } catch (err) {
    setError("Eroare de rețea.");
    console.error(err);
  }
};


  return (
    <div className="App">
      <h1>{isLogin ? "Login" : "Sign Up"}</h1>

      <div className="chat-box2">
        <form onSubmit={handleSubmit}>
          {!isLogin && (
            <input
              type="email"
              name="email"
              placeholder="Email"
              value={formData.email}
              onChange={handleChange}
              required
            />
          )}

          <input
            type="text"
            name="username"
            placeholder="Username"
            value={formData.username}
            onChange={handleChange}
            required
          />

          <input
            type="password"
            name="password"
            placeholder="Parola"
            value={formData.password}
            onChange={handleChange}
            required
          />

          <button type="submit">{isLogin ? "Login" : "Sign Up"}</button>
        </form>

        {error && <p style={{ color: "red", textAlign: "center", marginTop: "10px" }}>{error}</p>}

        <p style={{ textAlign: "center", marginTop: "10px", color: "black" }}>
          {isLogin ? "Nu ai cont?" : "Ai deja cont?"}{" "}
          <span
            style={{ color: "#4B0082", cursor: "pointer", fontWeight: "bold" }}
            onClick={() => {
              setIsLogin(!isLogin);
              setError(null);
              setFormData({ username: "", password: "", email: "" });
            }}
          >
            {isLogin ? "Înregistrează-te" : "Login"}
          </span>
        </p>
      </div>
    </div>
  );
}
