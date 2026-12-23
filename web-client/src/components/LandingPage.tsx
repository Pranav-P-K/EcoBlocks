import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import './LandingPage.css';
import earthImage from '../assets/earth.png';

const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleLaunch = (e: React.MouseEvent) => {
    e.preventDefault();
    navigate('/dashboard', { replace: true });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    const stars = Array.from({ length: Math.floor((window.innerWidth * window.innerHeight) / 1500) }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: Math.random() * 1.5,
      speed: Math.random() * 0.5 + 0.1,
    }));

    let animationFrameId: number;
    const animate = () => {
      ctx.fillStyle = 'rgba(10, 10, 25, 0.8)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      stars.forEach((star) => {
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        ctx.fill();
        star.y += star.speed;
        if (star.y > canvas.height) {
          star.y = 0;
          star.x = Math.random() * canvas.width;
        }
      });
      animationFrameId = requestAnimationFrame(animate);
    };
    animate();
    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, []);

  return (
    <div className="landing-container">
      <canvas ref={canvasRef} className="space-bg" />
      <div className="content-wrapper">
        <div className="header-content">
          <div style={{ display: 'inline-block', padding: '5px 14px', borderRadius: '999px', background: 'rgba(16,185,129,0.16)', border: '1px solid rgba(52,211,153,0.45)', color: '#6ee7b7', fontSize: '0.8rem', fontWeight: 700, marginBottom: '16px', letterSpacing: '0.4px' }}>
            PITHON&apos;26 · ROUND 3 · TEAM PI012 (HYPE)
          </div>
          <h1 className="main-heading">EcoTwin India: From Data to Decision</h1>
          <p className="subtitle">
            An interactive 3D Air Quality Monitoring &amp; Decision Support Digital Twin fusing
            315,648 verified CPCB hourly records (12 stations, 5 Indian cities, 2023–2025),
            automated sensor forensics, and zero-leakage ML PM2.5 proxy estimation (R² = 0.822).
          </p>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '8px' }}>
            <button className="demo-button" onClick={handleLaunch}>
              Launch 3D Digital Twin →
            </button>
          </div>
          <div style={{ marginTop: '20px', display: 'flex', gap: '18px', flexWrap: 'wrap', fontSize: '0.82rem', color: '#94a3b8' }}>
            <span>✓ 12 Real CPCB/SPCB Stations</span>
            <span>✓ Sensor Anomaly Forensics</span>
            <span>✓ Live OLS-3 PM2.5 Estimator</span>
            <span>✓ Public &amp; Authority Modes</span>
          </div>
        </div>
        <div className="earth-container">
          <img src={earthImage} alt="Earth" className="earth-image" />
        </div>
      </div>
    </div>
  );
};

export default LandingPage;
