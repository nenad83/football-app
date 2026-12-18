import React, { useState } from 'react';

export default function PressConferenceModal({
  newsItem,
  onComplete,
  onClose
}) {
  const pc = newsItem?.pressConference;
  const questions = Array.isArray(pc?.questions) ? pc.questions : [];
  const [stepIdx, setStepIdx] = useState(0);
  const [pickedAnswers, setPickedAnswers] = useState([]);
  const [lastReaction, setLastReaction] = useState(null);

  if (!newsItem || !pc || questions.length === 0) return null;

  const rawSpeaker = pc?.opponentComment?.speaker;
  const safeSpeaker = typeof rawSpeaker === 'string' ? rawSpeaker : (rawSpeaker?.name || 'Rival Manager');
  const healText = (txt) => String(txt || '').replace(/\[object Object\]/g, safeSpeaker);

  const isFinished = stepIdx >= questions.length;
  const currentQ = !isFinished ? questions[stepIdx] : null;

  // Soft per-conference caps so answers feel meaningful without breaking confidence gauges
  const rawFanTotal = pickedAnswers.reduce((sum, a) => sum + (a.fanDelta || 0), 0);
  const rawBoardTotal = pickedAnswers.reduce((sum, a) => sum + (a.boardDelta || 0), 0);
  const finalFanDelta = Math.max(-3, Math.min(3, rawFanTotal));
  const finalBoardDelta = Math.max(-2, Math.min(2, rawBoardTotal));

  const handleSelectAnswer = (ans) => {
    const entry = {
      subject: currentQ.subject,
      journalist: `${currentQ.journalist?.name || 'Reporter'} (${currentQ.journalist?.outlet || 'Press'})`,
      prompt: healText(currentQ.prompt),
      tone: ans.tone,
      icon: ans.icon,
      quote: healText(ans.text),
      reaction: healText(ans.reaction),
      fanDelta: ans.fanDelta || 0,
      boardDelta: ans.boardDelta || 0
    };
    setPickedAnswers(prev => [...prev, entry]);
    setLastReaction(ans.reaction);
    setStepIdx(prev => prev + 1);
  };

  const handleFinish = () => {
    if (onComplete) {
      onComplete(newsItem.id, {
        attended: true,
        declined: false,
        summaryQuotes: pickedAnswers,
        fanDeltaApplied: finalFanDelta,
        boardDeltaApplied: finalBoardDelta
      });
    }
  };

  const formatDelta = (val) => {
    if (val > 0) return `+${val}%`;
    if (val < 0) return `${val}%`;
    return 'No change';
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        backgroundColor: 'rgba(2, 6, 15, 0.88)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '760px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '22px 24px',
          background: 'linear-gradient(180deg, rgba(14, 22, 38, 0.98) 0%, rgba(8, 13, 24, 0.99) 100%)',
          border: '1px solid rgba(56, 189, 248, 0.4)',
          borderRadius: '14px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.75)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}
      >
        {/* Top Press Room Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '12px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          paddingBottom: '12px'
        }}>
          <div>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 10px',
              borderRadius: '12px',
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: '#38bdf8',
              fontSize: '10px',
              fontFamily: 'Orbitron',
              fontWeight: 'bold',
              letterSpacing: '1px',
              marginBottom: '6px'
            }}>
              <span>🎙️</span>
              <span>LIVE MEDIA ROOM</span>
              {!isFinished && (
                <span style={{ color: '#ffd700', marginLeft: '4px' }}>
                  • QUESTION {stepIdx + 1} OF {questions.length}
                </span>
              )}
            </div>
            <h2 style={{ margin: 0, fontSize: '18px', fontFamily: 'Orbitron', color: '#fff', letterSpacing: '0.5px' }}>
              {healText(pc.title)}
            </h2>
            <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '3px' }}>
              {healText(pc.subtitle)}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              color: '#cbd5e1',
              borderRadius: '6px',
              padding: '5px 10px',
              cursor: 'pointer',
              fontFamily: 'Orbitron',
              fontSize: '10px',
              flexShrink: 0
            }}
          >
            ✕ CLOSE
          </button>
        </div>

        {/* Opponent Manager Comment Box (if present) */}
        {pc.opponentComment && (
          <div style={{
            padding: '12px 14px',
            borderRadius: '8px',
            background: 'rgba(255, 69, 0, 0.09)',
            borderLeft: '3px solid #ff7043',
            border: '1px solid rgba(255, 112, 67, 0.3)'
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '5px',
              fontSize: '10px',
              fontFamily: 'Orbitron'
            }}>
              <span style={{ color: '#ffab91', fontWeight: 'bold' }}>
                {pc.opponentComment.moodLabel || '🎙️ OPPONENT MANAGER'}
              </span>
              <span style={{ color: '#94a3b8' }}>
                {safeSpeaker} ({pc.opponentComment.team})
              </span>
            </div>
            <div style={{ fontSize: '12.5px', color: '#f8fafc', fontStyle: 'italic', lineHeight: 1.45 }}>
              {pc.opponentComment.quote}
            </div>
          </div>
        )}

        {/* Previous Question Reaction Banner */}
        {lastReaction && !isFinished && (
          <div style={{
            padding: '8px 12px',
            borderRadius: '6px',
            background: 'rgba(0, 255, 100, 0.08)',
            border: '1px solid rgba(0, 255, 100, 0.25)',
            color: '#a7f3d0',
            fontSize: '11.5px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <span>📰</span>
            <span>{lastReaction}</span>
          </div>
        )}

        {/* Active Question */}
        {!isFinished && currentQ && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{
              padding: '14px 16px',
              borderRadius: '10px',
              background: 'rgba(0, 0, 0, 0.45)',
              border: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                marginBottom: '8px'
              }}>
                <span style={{
                  fontSize: '10px',
                  fontFamily: 'Orbitron',
                  color: '#ffd700',
                  background: 'rgba(255, 215, 0, 0.12)',
                  border: '1px solid rgba(255, 215, 0, 0.35)',
                  borderRadius: '4px',
                  padding: '2px 8px',
                  fontWeight: 'bold'
                }}>
                  {String(currentQ.subject || 'PRESS QUESTION').toUpperCase()}
                </span>
                <span style={{ fontSize: '11px', color: '#38bdf8', fontWeight: 'bold' }}>
                  🎤 {currentQ.journalist?.name || 'Reporter'} • <span style={{ color: '#94a3b8', fontWeight: 'normal' }}>{currentQ.journalist?.outlet || 'Press Desk'}</span>
                </span>
              </div>
              <div style={{ fontSize: '14px', color: '#fff', lineHeight: 1.55, fontWeight: '500' }}>
                “{healText(currentQ.prompt)}”
              </div>
            </div>

            <div style={{ fontSize: '10px', fontFamily: 'Orbitron', color: '#94a3b8', letterSpacing: '1px' }}>
              CHOOSE YOUR RESPONSE:
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(currentQ.answers || []).map((ans, idx) => (
                <button
                  key={`${currentQ.subject}_${idx}`}
                  type="button"
                  onClick={() => handleSelectAnswer(ans)}
                  style={{
                    textAlign: 'left',
                    padding: '11px 14px',
                    borderRadius: '8px',
                    background: 'rgba(30, 41, 59, 0.6)',
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    color: '#f1f5f9',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    transition: 'border-color 0.15s ease, background 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#38bdf8';
                    e.currentTarget.style.background = 'rgba(56, 189, 248, 0.14)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.25)';
                    e.currentTarget.style.background = 'rgba(30, 41, 59, 0.6)';
                  }}
                >
                  <span style={{
                    padding: '3px 8px',
                    borderRadius: '5px',
                    background: 'rgba(0, 0, 0, 0.45)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    fontSize: '9.5px',
                    fontFamily: 'Orbitron',
                    color: '#38bdf8',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    marginTop: '1px'
                  }}>
                    {ans.icon} {ans.tone}
                  </span>
                  <span style={{ fontSize: '12.5px', lineHeight: 1.45, color: '#e2e8f0' }}>
                    {ans.text}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Conference Complete Summary */}
        {isFinished && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{
              padding: '14px 16px',
              borderRadius: '10px',
              background: 'rgba(0, 255, 100, 0.08)',
              border: '1px solid rgba(0, 255, 100, 0.35)'
            }}>
              <div style={{ fontSize: '12px', fontFamily: 'Orbitron', color: '#00ff64', fontWeight: 'bold', marginBottom: '6px' }}>
                ✓ PRESS CONFERENCE CONCLUDED
              </div>
              <div style={{ fontSize: '12px', color: '#cbd5e1', lineHeight: 1.5 }}>
                Your quotes are hitting the back pages right now. Here is how the club reacted:
              </div>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '10px' }}>
                <span style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  background: 'rgba(0, 0, 0, 0.45)',
                  border: `1px solid ${finalFanDelta > 0 ? 'rgba(0,255,100,0.4)' : (finalFanDelta < 0 ? 'rgba(255,80,80,0.4)' : 'rgba(255,255,255,0.15)')}`,
                  color: finalFanDelta > 0 ? '#00ff64' : (finalFanDelta < 0 ? '#ff6b6b' : '#94a3b8'),
                  fontSize: '11px',
                  fontFamily: 'Orbitron',
                  fontWeight: 'bold'
                }}>
                  ❤️ FANS: {formatDelta(finalFanDelta)}
                </span>
                <span style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  background: 'rgba(0, 0, 0, 0.45)',
                  border: `1px solid ${finalBoardDelta > 0 ? 'rgba(0,229,255,0.4)' : (finalBoardDelta < 0 ? 'rgba(255,80,80,0.4)' : 'rgba(255,255,255,0.15)')}`,
                  color: finalBoardDelta > 0 ? '#00e5ff' : (finalBoardDelta < 0 ? '#ff6b6b' : '#94a3b8'),
                  fontSize: '11px',
                  fontFamily: 'Orbitron',
                  fontWeight: 'bold'
                }}>
                  💼 BOARD: {formatDelta(finalBoardDelta)}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {pickedAnswers.map((item, idx) => (
                <div
                  key={`recap_${idx}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    background: 'rgba(0, 0, 0, 0.35)',
                    border: '1px solid rgba(255, 255, 255, 0.08)'
                  }}
                >
                  <div style={{ fontSize: '9.5px', fontFamily: 'Orbitron', color: '#ffd700', marginBottom: '3px' }}>
                    {item.subject} • {item.icon} {item.tone}
                  </div>
                  <div style={{ fontSize: '12px', color: '#f8fafc', fontStyle: 'italic' }}>
                    {item.quote}
                  </div>
                  <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>
                    → {item.reaction}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleFinish}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                background: 'linear-gradient(90deg, rgba(0, 229, 255, 0.22), rgba(0, 255, 100, 0.22))',
                border: '1px solid #00ff64',
                color: '#00ff64',
                fontFamily: 'Orbitron',
                fontSize: '12px',
                fontWeight: 'bold',
                letterSpacing: '1px',
                cursor: 'pointer'
              }}
            >
              ✓ FINISH & PUBLISH TO NEWS DESK
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
