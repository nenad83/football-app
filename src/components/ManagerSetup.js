import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import NationFlag from './NationFlag';
import { NATIONALITIES, resolveNationality } from '../utils/nationalities';
import {
  DEFAULT_MANAGER_SETUP,
  formatManagerFullName,
  formatManagerGenderLabel,
  getManagerDefaultAvatarEmoji,
  loadManagerSetup,
  saveManagerSetup
} from '../utils/managerProgression';
import '../App.css';

const GENDER_OPTIONS = [
  { id: 'male', label: 'Male', icon: '♂' },
  { id: 'female', label: 'Female', icon: '♀' },
  { id: 'other', label: 'Other', icon: '⚧' }
];

export default function ManagerSetup({
  embedded = false,
  subtitle = 'CREATE YOUR MANAGER PROFILE BEFORE TAKING CHARGE',
  submitLabel = 'CONFIRM MANAGER & CONTINUE ➔',
  backLabel = '➔ RETURN TO CABINET',
  onBack = null,
  onComplete = null
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo') || '/';

  const initialSetup = loadManagerSetup();
  const [firstName, setFirstName] = useState(initialSetup.firstName);
  const [lastName, setLastName] = useState(initialSetup.lastName);
  const [nationality, setNationality] = useState(initialSetup.nationality);
  const [gender, setGender] = useState(initialSetup.gender || 'male');
  const [photo, setPhoto] = useState(initialSetup.photo || null);

  const previewName = formatManagerFullName(
    firstName.trim() || DEFAULT_MANAGER_SETUP.firstName,
    lastName.trim() || DEFAULT_MANAGER_SETUP.lastName
  );
  const resolvedNationality = resolveNationality(nationality);

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 200;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        const minDim = Math.min(img.width, img.height);
        const startX = (img.width - minDim) / 2;
        const startY = (img.height - minDim) / 2;

        ctx.drawImage(img, startX, startY, minDim, minDim, 0, 0, size, size);
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.85);
        setPhoto(compressedBase64);
      };
      img.src = uploadEvent.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleResetDefault = () => {
    setFirstName(DEFAULT_MANAGER_SETUP.firstName);
    setLastName(DEFAULT_MANAGER_SETUP.lastName);
    setNationality(DEFAULT_MANAGER_SETUP.nationality);
    setGender(DEFAULT_MANAGER_SETUP.gender);
    setPhoto(null);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const saved = saveManagerSetup({
      firstName: firstName.trim() || DEFAULT_MANAGER_SETUP.firstName,
      lastName: lastName.trim() || DEFAULT_MANAGER_SETUP.lastName,
      nationality,
      gender,
      photo
    });

    if (typeof onComplete === 'function') {
      onComplete(saved);
    } else {
      navigate(returnTo);
    }
  };

  const handleBack = () => {
    if (typeof onBack === 'function') {
      onBack();
    } else {
      navigate(returnTo);
    }
  };

  const content = (
    <div
      className="animated-slide-in"
      style={{
        width: '100%',
        maxWidth: '800px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '20px'
      }}
    >
      <div className="matchheader selector-header">
        <h1 className="glowing-header-text">MANAGER CREATION</h1>
        <p className="lobby-subtitle">{subtitle}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="team-select-card"
        style={{
          width: '100%',
          maxWidth: '800px',
          padding: '28px',
          display: 'flex',
          flexDirection: 'column',
          gap: '22px',
          boxSizing: 'border-box'
        }}
      >
        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: '24px',
            alignItems: 'center'
          }}
        >
          {/* Left Column: Portrait & Live Card Preview */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
              background: 'rgba(0, 0, 0, 0.38)',
              border: '1px solid rgba(0, 255, 100, 0.18)',
              borderRadius: '12px',
              padding: '20px 16px'
            }}
          >
            <span
              style={{
                fontSize: '10px',
                color: '#00ff64',
                fontFamily: 'Orbitron, sans-serif',
                letterSpacing: '1.2px',
                fontWeight: 'bold'
              }}
            >
              MANAGER PORTRAIT
            </span>

            <div
              style={{
                width: '180px',
                height: '180px',
                borderRadius: 0,
                border: '2.5px solid #00ff64',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(0, 0, 0, 0.55)',
                boxShadow: '0 0 18px rgba(0, 255, 100, 0.2)'
              }}
            >
              {photo ? (
                <img
                  src={photo}
                  alt="Manager Portrait"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span style={{ fontSize: '68px' }}>{getManagerDefaultAvatarEmoji(gender)}</span>
              )}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <label
                className="glowing-btn"
                style={{
                  padding: '6px 12px',
                  fontSize: '10px',
                  cursor: 'pointer',
                  borderColor: '#00ff64',
                  color: '#00ff64',
                  background: 'rgba(0, 255, 100, 0.08)',
                  borderRadius: '6px',
                  fontWeight: 'bold'
                }}
              >
                📷 UPLOAD PHOTO
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  style={{ display: 'none' }}
                />
              </label>

              {photo && (
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  style={{
                    padding: '6px 10px',
                    fontSize: '10px',
                    cursor: 'pointer',
                    border: '1px solid rgba(255, 90, 90, 0.45)',
                    color: '#ff8a8a',
                    background: 'rgba(255, 90, 90, 0.08)',
                    borderRadius: '6px',
                    fontWeight: 'bold',
                    fontFamily: 'Orbitron, sans-serif'
                  }}
                >
                  ✕ REMOVE
                </button>
              )}
            </div>

            {/* Live Identity Preview */}
            <div
              style={{
                marginTop: '4px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px',
                textAlign: 'center'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
                {nationality && <NationFlag nation={nationality} size={22} />}
                <span style={{ fontSize: '16px', fontWeight: 'bold', color: '#fff', fontFamily: 'Orbitron, sans-serif' }}>
                  {previewName}
                </span>
              </div>
              <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                {resolvedNationality ? resolvedNationality.name : 'No Nationality'} • {formatManagerGenderLabel(gender)}
              </span>
            </div>
          </div>

          {/* Right Column: Manager Identity Fields */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
            {/* First Name */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label
                htmlFor="manager-first-name"
                style={{
                  fontSize: '10.5px',
                  color: '#00ff64',
                  fontWeight: 'bold',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  textAlign: 'left'
                }}
              >
                First Name
              </label>
              <input
                id="manager-first-name"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Sir"
                maxLength={20}
                style={{
                  background: 'rgba(0, 0, 0, 0.55)',
                  border: '1px solid rgba(0, 255, 100, 0.3)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  color: '#fff',
                  fontSize: '14px',
                  outline: 'none',
                  width: '100%',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Second Name */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label
                htmlFor="manager-last-name"
                style={{
                  fontSize: '10.5px',
                  color: '#00ff64',
                  fontWeight: 'bold',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  textAlign: 'left'
                }}
              >
                Second Name
              </label>
              <input
                id="manager-last-name"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Alex"
                maxLength={20}
                style={{
                  background: 'rgba(0, 0, 0, 0.55)',
                  border: '1px solid rgba(0, 255, 100, 0.3)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  color: '#fff',
                  fontSize: '14px',
                  outline: 'none',
                  width: '100%',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            {/* Nationality */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label
                htmlFor="manager-nationality"
                style={{
                  fontSize: '10.5px',
                  color: '#00e5ff',
                  fontWeight: 'bold',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  textAlign: 'left'
                }}
              >
                Nationality
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '30px', display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
                  {nationality ? <NationFlag nation={nationality} size={26} /> : <span style={{ fontSize: '18px' }}>🏳️</span>}
                </div>
                <select
                  id="manager-nationality"
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  style={{
                    flex: 1,
                    background: 'rgba(0, 0, 0, 0.65)',
                    border: '1px solid rgba(0, 229, 255, 0.3)',
                    borderRadius: '8px',
                    padding: '10px 10px',
                    color: '#fff',
                    fontSize: '13px',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="">-- Select Nationality --</option>
                  {NATIONALITIES.map((nat) => (
                    <option key={nat.code} value={nat.code}>
                      {nat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Gender */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span
                style={{
                  fontSize: '10.5px',
                  color: '#ffd700',
                  fontWeight: 'bold',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  textAlign: 'left'
                }}
              >
                Gender
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {GENDER_OPTIONS.map((opt) => {
                  const active = gender === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGender(opt.id)}
                      style={{
                        padding: '9px 10px',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontFamily: 'Orbitron, sans-serif',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        border: active ? '1.5px solid #ffd700' : '1px solid rgba(255, 255, 255, 0.14)',
                        background: active ? 'rgba(255, 215, 0, 0.14)' : 'rgba(0, 0, 0, 0.45)',
                        color: active ? '#ffd700' : '#cbd5e1',
                        boxShadow: active ? '0 0 12px rgba(255, 215, 0, 0.22)' : 'none',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {opt.icon} {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            paddingTop: '18px'
          }}
        >
          <button
            type="submit"
            className="play-match-btn glowing-btn"
            style={{ width: '100%', maxWidth: '420px', fontSize: '14px', padding: '13px 22px' }}
          >
            {submitLabel}
          </button>

          <button
            type="button"
            onClick={handleResetDefault}
            style={{
              background: 'transparent',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              borderRadius: '6px',
              color: '#94a3b8',
              padding: '6px 12px',
              fontSize: '11px',
              cursor: 'pointer'
            }}
          >
            ↺ Reset Default (Sir Alex)
          </button>
        </div>
      </form>

      <div style={{ marginTop: '6px' }}>
        <button type="button" className="back-home-btn" onClick={handleBack}>
          {backLabel}
        </button>
      </div>
    </div>
  );

  if (embedded) {
    return content;
  }

  return <div className="Match team-select-container">{content}</div>;
}
