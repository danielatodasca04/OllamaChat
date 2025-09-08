import React, { useState, useEffect } from "react";
import LoginSignup from "./LoginSignup";
import App from "./App";

export default function AuthWrapper() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [token, setToken] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const savedToken = localStorage.getItem("token");
    const savedUserId = localStorage.getItem("userId");
    
    if (savedToken && savedUserId) {
      setToken(savedToken);
      setUserId(savedUserId);
      setIsAuthenticated(true);
    }
    setIsLoading(false);
  }, []);

  const handleAuthSuccess = (receivedToken, receivedUserId) => {
    setIsAuthenticated(true);
    setToken(receivedToken);
    setUserId(receivedUserId);
    localStorage.setItem("token", receivedToken);
    localStorage.setItem("userId", receivedUserId);
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setToken(null);
    setUserId(null);
    localStorage.removeItem("token");
    localStorage.removeItem("userId");
    // localStorage.removeItem("chatId");
  };

  if (isLoading) {
    return <div>Loading...</div>;
  }

  return (
    <>
      {isAuthenticated ? (
        <App token={token} userId={userId} onLogout={handleLogout} />
      ) : (
        <LoginSignup onAuthSuccess={handleAuthSuccess} setToken={setToken} />
      )}
    </>
  );
}
