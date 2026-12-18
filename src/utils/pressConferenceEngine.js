/**
 * pressConferenceEngine.js
 *
 * Organized subject-based question pools and dynamic generators for:
 *  1. Beginning-of-Season / Tournament Opener Press Conferences
 *  2. Pre-Match Press Conferences (with live Opponent Manager comments & mind games)
 *  3. Post-Match Press Conferences (reacting to exact scoreline, upset/win/draw/loss, stage)
 *
 * Works seamlessly for League Career, Domestic Cups, European Cups, and International Tournaments.
 */

import { RIVALRIES } from './newsGenerator';

const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

const pickUnique = (arr, count) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(count, copy.length));
};

const MEDIA_OUTLETS_BY_COUNTRY = {
  England: ['The Daily Telegraph', 'FourFourTwo', 'Sky Sports News', 'The Guardian', 'BBC Sport'],
  Spain: ['Marca', 'Diario AS', 'Mundo Deportivo', 'El País', 'Cadena SER'],
  Italy: ['La Gazzetta dello Sport', 'Corriere dello Sport', 'Tuttosport', 'Sky Sport Italia'],
  Germany: ['Kicker', 'Bild Sport', 'Süddeutsche Zeitung', 'Sport1'],
  France: ["L'Équipe", 'France Football', 'RMC Sport', 'Le Parisien'],
  Netherlands: ['Voetbal International', 'De Telegraaf', 'NOS Sport'],
  Portugal: ['A Bola', 'Record', 'O Jogo'],
  Argentina: ['Olé', 'La Nación Deportes', 'TyC Sports'],
  Brazil: ['Globo Esporte', 'Placar', 'Lance!'],
  default: ['World Soccer', 'EuroSport Desk', 'The Football Gazette', 'Continental Press', 'Matchday Wire']
};

const JOURNALIST_NAMES = [
  'Martin Tyler', 'Henry Winter', 'Gabriele Marcotti', 'Sid Lowe',
  'Raphael Honigstein', 'Julien Laurens', 'Claire Balding', 'James Richardson',
  'Elena Rossi', 'Carlos Mendoza', 'Lukas Weber', 'Tomás Silva',
  'David Ornstein', 'Guillem Balagué', 'Fabrizio Moretti', 'Nadia Kovač'
];

function getJournalist(country) {
  const outlets = MEDIA_OUTLETS_BY_COUNTRY[country] || MEDIA_OUTLETS_BY_COUNTRY.default;
  return {
    name: pickRandom(JOURNALIST_NAMES),
    outlet: pickRandom(outlets)
  };
}

function findRivalryName(teamA = '', teamB = '') {
  const a = String(teamA || '').toLowerCase();
  const b = String(teamB || '').toLowerCase();
  if (!a || !b) return null;
  const hit = RIVALRIES.find(r =>
    r.teams.some(t => a.includes(t)) && r.teams.some(t => b.includes(t)) &&
    r.teams.filter(t => a.includes(t) || b.includes(t)).length >= 2
  );
  return hit ? hit.name : null;
}

function normalizeManagerName(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') return raw.trim() || null;
  if (typeof raw === 'object' && typeof raw.name === 'string') return raw.name.trim() || null;
  return null;
}

/**
 * Generates an animated opponent manager quote so rival managers feel alive.
 */
function buildOpponentManagerComment({
  oppManager,
  oppTeam,
  playerManager,
  playerTeam,
  isDerby,
  isKnockout,
  playerIsStronger,
  oppIsStronger,
  competitionName
}) {
  const mgr = normalizeManagerName(oppManager) || `${oppTeam} boss`;

  const mindGameQuotes = [
    {
      mood: 'provocative',
      moodLabel: '🔥 MIND GAMES',
      quote: `"${playerManager} talks a big game, but ${playerTeam} have clear weaknesses we're ready to exploit. Pressure gets to everyone eventually."`,
      question: `${oppTeam} manager ${mgr} just questioned your composure and claimed ${playerTeam} have clear weaknesses. How do you respond?`
    },
    {
      mood: 'provocative',
      moodLabel: '🔥 PROVOCATION',
      quote: `"Honestly, I don't think ${playerTeam} can live with our intensity over 90 minutes. ${playerManager} will have to park the bus if they want anything here."`,
      question: `${mgr} suggested you'll have to park the bus to survive against ${oppTeam}. Is that mind games, or does it fire you up?`
    },
    {
      mood: 'provocative',
      moodLabel: '⚔️ CHALLENGE',
      quote: `"Everyone keeps praising ${playerManager}, yet we'll see what ${playerTeam} are really made of when the whistle blows."`,
      question: `${mgr} threw down the gauntlet ahead of this clash, doubting the hype around ${playerTeam}. What's your reply?`
    }
  ];

  const respectfulQuotes = [
    {
      mood: 'respectful',
      moodLabel: '🤝 RESPECT',
      quote: `"I have huge admiration for what ${playerManager} is building at ${playerTeam}. They are well-organized and dangerous — we must be at 100%."`,
      question: `${oppTeam} boss ${mgr} praised your work at ${playerTeam} in his press conference today. Do you share that mutual respect?`
    },
    {
      mood: 'respectful',
      moodLabel: '🧠 TACTICAL PRAISE',
      quote: `"${playerTeam} play smart, brave football under ${playerManager}. It's going to be a fascinating tactical chess match."`,
      question: `${mgr} called this fixture a tactical chess match and complimented ${playerTeam}'s style. Are you flattered or wary of flattery?`
    }
  ];

  const underdogQuotes = [
    {
      mood: 'underdog',
      moodLabel: '⚡ UNDERDOG WARNING',
      quote: `"Nobody expects ${oppTeam} to beat ${playerTeam}, and that suits us fine. All the pressure is on ${playerManager} — we have nothing to lose."`,
      question: `${mgr} says all the pressure is squarely on ${playerTeam} as favorites. Does that underdog mentality make ${oppTeam} more dangerous?`
    }
  ];

  const derbyQuotes = [
    {
      mood: 'derby',
      moodLabel: '⚔️ DERBY FIRE',
      quote: `"Form goes out the window in a derby. Our supporters want blood, sweat, and victory over ${playerTeam} — we won't take a backward step!"`,
      question: `${mgr} is already stoking the fires ahead of this ${isDerby || 'derby'} clash. How do you keep your players focused yet hungry?`
    }
  ];

  const knockoutQuotes = [
    {
      mood: 'knockout',
      moodLabel: '🏆 KNOCKOUT TENSION',
      quote: `"In ${competitionName || 'knockout football'}, one mistake sends you home. Let's see if ${playerManager} and ${playerTeam} have the nerve for the big stage."`,
      question: `${mgr} questioned whether ${playerTeam} have the nerve for this ${competitionName || 'knockout'} showdown. What's your message back?`
    }
  ];

  let pool = [...mindGameQuotes, ...respectfulQuotes];
  if (isDerby) pool = [...derbyQuotes, ...mindGameQuotes];
  else if (isKnockout) pool = [...knockoutQuotes, ...mindGameQuotes, ...respectfulQuotes];
  else if (playerIsStronger) pool = [...underdogQuotes, ...mindGameQuotes, ...respectfulQuotes];
  else if (oppIsStronger) pool = [...mindGameQuotes, ...respectfulQuotes];

  const picked = pickRandom(pool);
  return {
    speaker: mgr,
    team: oppTeam,
    mood: picked.mood,
    moodLabel: picked.moodLabel,
    quote: picked.quote,
    question: picked.question
  };
}

/**
 * Generates a Beginning-of-Season / Tournament Opener Press Conference.
 */
export function generateSeasonStartPressConference({
  teamName,
  managerName = 'Manager',
  season = '2004/05',
  country = 'England',
  competitionName = 'League',
  expectationText = 'Finish Respectably',
  budget = 0,
  isTournament = false,
  round = 1
}) {
  const id = `press_season_start_${season}_${competitionName}_${teamName}`.replace(/\s+/g, '_').toLowerCase();

  const seasonPools = isTournament
    ? [
      {
        subject: 'Tournament Ambitions',
        journalist: getJournalist(country),
        prompt: `Welcome to ${competitionName}, ${managerName}. The whole nation is watching ${teamName} — how far can this squad realistically go?`,
        answers: [
          {
            tone: 'Confident',
            icon: '🔥',
            text: `"We didn't come here just to make up the numbers. ${teamName} are here to win ${competitionName}!"`,
            fanDelta: 2,
            boardDelta: 0,
            reaction: 'Supporters erupted in applause at your fearless ambition.'
          },
          {
            tone: 'Calm',
            icon: '🧠',
            text: `"We take it one match at a time. Our focus is getting out of the group with disciplined football and peaking in the knockouts."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'The federation appreciated your measured, composed tone.'
          },
          {
            tone: 'Cautious',
            icon: '🤝',
            text: `"There are many top sides in this tournament. Reaching our target of ${expectationText} will already require everything we have."`,
            fanDelta: -1,
            boardDelta: 1,
            reaction: 'Some fans wanted bolder words, though officials respected the realism.'
          },
          {
            tone: 'Defiant',
            icon: '⚡',
            text: `"Let the pundits underestimate ${teamName}. We'll do our talking on the pitch."`,
            fanDelta: 1,
            boardDelta: 0,
            reaction: 'A punchy soundbite that dominated the evening sports bulletins.'
          }
        ]
      },
      {
        subject: 'Squad Selection & Tactics',
        journalist: getJournalist(country),
        prompt: `There was plenty of debate around your squad selection and tactical system. Are your players fully ready for opening kickoff?`,
        answers: [
          {
            tone: 'Attacking',
            icon: '🔥',
            text: `"We've trained to play brave, front-foot football. Fans will see a hungry, energetic ${teamName} from minute one."`,
            fanDelta: 2,
            boardDelta: 0,
            reaction: 'Fans love the promise of attacking tournament football.'
          },
          {
            tone: 'Unified',
            icon: '🧠',
            text: `"Every player in this dressing room earned their place. Team spirit and tactical discipline win major cups."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'Pundits praised your backing of the dressing room.'
          },
          {
            tone: 'Guarded',
            icon: '🤝',
            text: `"I won't reveal our tactical hand to our opponents today — you'll see our plan when the teams walk out."`,
            fanDelta: 0,
            boardDelta: 1,
            reaction: 'A shrewd, tight-lipped response that gave nothing away.'
          },
          {
            tone: 'No Comment',
            icon: '🤐',
            text: `"Next question, please. My selections speak for themselves."`,
            fanDelta: 0,
            boardDelta: 0,
            reaction: 'You brushed off the selection debate cleanly.'
          }
        ]
      },
      {
        subject: 'Pressure & Expectations',
        journalist: getJournalist(country),
        prompt: `Major tournaments can make or break a manager's legacy overnight. Do you feel the weight of expectation?`,
        answers: [
          {
            tone: 'Embrace It',
            icon: '🔥',
            text: `"Pressure is a privilege. Leading ${teamName} into ${competitionName} is what every manager dreams of!"`,
            fanDelta: 2,
            boardDelta: 1,
            reaction: 'Front-page headline material — both fans and officials loved it.'
          },
          {
            tone: 'Professional',
            icon: '🧠',
            text: `"We focus only on preparation and execution. If we do the basics right, the results will follow."`,
            fanDelta: 0,
            boardDelta: 1,
            reaction: 'Calm leadership that reassured the tournament committee.'
          },
          {
            tone: 'Play It Down',
            icon: '🤝',
            text: `"Football is about moments and fine margins. We'll stay grounded no matter what happens."`,
            fanDelta: 0,
            boardDelta: 0,
            reaction: 'A level-headed answer that kept expectations in check.'
          },
          {
            tone: 'Fiery',
            icon: '⚡',
            text: `"You journalists love talking about pressure — my players are calm, focused, and ready to silence the doubters."`,
            fanDelta: 1,
            boardDelta: -1,
            reaction: 'Fans cheered your fiery edge, though the FA preferred a calmer tone.'
          }
        ]
      }
    ]
    : [
      {
        subject: 'Season Expectations',
        journalist: getJournalist(country),
        prompt: `A brand new ${season} season begins, ${managerName}! The board expects ${teamName} to "${expectationText}". Can you deliver — or even exceed that?`,
        answers: [
          {
            tone: 'Ambitious',
            icon: '🔥',
            text: `"That's the minimum. With this squad and these supporters behind us, ${teamName} are aiming even higher this season!"`,
            fanDelta: 2,
            boardDelta: 1,
            reaction: 'Supporters are buzzing and the board loved your hunger.'
          },
          {
            tone: 'Focused',
            icon: '🧠',
            text: `"The board's target is fair and clear. We'll work relentlessly every week to achieve ${expectationText}."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'The boardroom welcomed your alignment with club objectives.'
          },
          {
            tone: 'Cautious',
            icon: '🤝',
            text: `"It's a long, tough league. Let's stay humble, avoid injuries, and build momentum step by step."`,
            fanDelta: -1,
            boardDelta: 1,
            reaction: 'Sensible words for the board, though fans hoped for more fire.'
          },
          {
            tone: 'Defiant',
            icon: '⚡',
            text: `"Forget predictions — judge ${teamName} in May when the table is final."`,
            fanDelta: 1,
            boardDelta: 0,
            reaction: 'A no-nonsense message that set a steely tone for the campaign.'
          }
        ]
      },
      {
        subject: 'Transfer Window & Budget',
        journalist: getJournalist(country),
        prompt: budget > 0
          ? `With €${Number(budget).toLocaleString()}M available in the club coffers, should ${teamName} fans expect marquee signings before the window closes?`
          : `Transfer budgets are tight this season at ${teamName}. Will you be hunting for bargains or trusting the current squad?`,
        answers: [
          {
            tone: 'Active Market',
            icon: '🔥',
            text: `"We are actively scouting top talent. If the right player becomes available to elevate ${teamName}, we will strike!"`,
            fanDelta: 2,
            boardDelta: 0,
            reaction: 'Transfer excitement surged among the fanbase.'
          },
          {
            tone: 'Smart Business',
            icon: '🧠',
            text: `"We won't spend recklessly just for headlines. Every signing must fit our tactics and wage structure."`,
            fanDelta: 0,
            boardDelta: 2,
            reaction: 'The club directors were thrilled by your financial responsibility.'
          },
          {
            tone: 'Back the Squad',
            icon: '🤝',
            text: `"I already have tremendous faith in the players in this dressing room. Cohesion beats panic buying."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'A classy vote of confidence in your existing players.'
          },
          {
            tone: 'Secretive',
            icon: '🤐',
            text: `"I never discuss transfer targets in public — it only inflates prices."`,
            fanDelta: 0,
            boardDelta: 1,
            reaction: 'Classic shrewd management; reporters had to move on.'
          }
        ]
      },
      {
        subject: 'Tactical Identity',
        journalist: getJournalist(country),
        prompt: `How do you want ${teamName} to be remembered tactically during this ${season} campaign?`,
        answers: [
          {
            tone: 'Entertaining',
            icon: '🔥',
            text: `"Fast, brave, attacking football that gets fans off their seats every single matchday!"`,
            fanDelta: 2,
            boardDelta: 0,
            reaction: 'The local press celebrated your commitment to entertaining football.'
          },
          {
            tone: 'Balanced',
            icon: '🧠',
            text: `"Adaptable and intelligent — clinical when we attack, compact and hard to beat without the ball."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'Analysts praised your balanced modern outlook.'
          },
          {
            tone: 'Hard to Beat',
            icon: '🛡️',
            text: `"Defenses win trophies. If opponents hate playing against ${teamName}, we'll have a great season."`,
            fanDelta: 0,
            boardDelta: 1,
            reaction: 'Pragmatic, gritty, and respected by the old-school press.'
          },
          {
            tone: 'No Comment',
            icon: '🤐',
            text: `"I'd rather show our opponents on the pitch than explain it in a press room."`,
            fanDelta: 0,
            boardDelta: 0,
            reaction: 'Short and sharp — keeping rival scouts guessing.'
          }
        ]
      }
    ];

  return {
    id,
    pressKey: id,
    round,
    dateStr: isTournament ? `${competitionName} Opener` : `Season ${season} Launch`,
    category: 'press',
    title: isTournament
      ? `🎙️ Pre-Tournament Press Conference: ${teamName} Ready for ${competitionName}`
      : `🎙️ Season Launch Press Conference: ${managerName} Addresses the Media`,
    summary: isTournament
      ? `Journalists have gathered ahead of ${competitionName} to quiz ${managerName} on ${teamName}'s ambitions, tactics, and pressure on the big stage.`
      : `The media room is packed ahead of the ${season} campaign! Reporters want ${managerName}'s verdict on ${teamName}'s season goals, transfers, and tactical blueprint.`,
    body: isTournament
      ? `Media representatives from across the football world are awaiting ${managerName} in the official ${competitionName} press room. Attend the conference to set the tone for ${teamName}'s campaign.`
      : `Ahead of opening day in ${season}, local and national journalists have assembled at the club's media center. Attend the Season Launch Press Conference to speak on your board target (${expectationText}), transfer plans, and tactical identity.`,
    isRead: false,
    pressConference: {
      type: 'season_start',
      title: isTournament ? `${competitionName} Opening Press Conference` : `${season} Season Launch Press Conference`,
      subtitle: `${teamName} • Manager ${managerName}`,
      competitionName,
      opponentComment: null,
      questions: seasonPools,
      attended: false,
      declined: false,
      summaryQuotes: [],
      fanDeltaApplied: 0,
      boardDeltaApplied: 0
    }
  };
}

/**
 * Generates a Pre-Match Press Conference before any League, Cup, European, or Tournament fixture.
 */
export function generatePreMatchPressConference({
  pressKey,
  teamName,
  managerName = 'Manager',
  opponentName,
  opponentManager = null,
  isHome = true,
  competitionName = 'League',
  country = 'England',
  round = 1,
  dateStr = 'Pre-Match',
  playerPos = null,
  oppPos = null,
  playerRating = 7,
  oppRating = 7,
  isKnockout = false,
  stageName = null,
  starPlayer = null,
  injuredPlayer = null
}) {
  const rivalryName = findRivalryName(teamName, opponentName);
  const playerIsStronger = (playerRating - oppRating) >= 1;
  const oppIsStronger = (oppRating - playerRating) >= 1;

  // ~55% of matches (and 85% of derbies/knockouts) feature an active Opponent Manager comment!
  const includeOppComment = Boolean(opponentName) && (
    rivalryName || isKnockout ? Math.random() < 0.85 : Math.random() < 0.55
  );
  const oppComment = includeOppComment
    ? buildOpponentManagerComment({
      oppManager: opponentManager,
      oppTeam: opponentName,
      playerManager: managerName,
      playerTeam: teamName,
      isDerby: rivalryName,
      isKnockout,
      playerIsStronger,
      oppIsStronger,
      competitionName: stageName || competitionName
    })
    : null;

  const questions = [];

  // Q1: Opponent Manager Mind Games / Quote (when present!)
  if (oppComment) {
    const isProvocative = oppComment.mood === 'provocative' || oppComment.mood === 'derby' || oppComment.mood === 'knockout';
    questions.push({
      subject: isProvocative ? 'Manager Mind Games' : 'Opponent Boss Remarks',
      journalist: getJournalist(country),
      prompt: oppComment.question,
      answers: isProvocative
        ? [
          {
            tone: 'Fire Back',
            icon: '🔥',
            text: `"${oppComment.speaker} should worry about ${opponentName}'s own problems. We'll give him our answer on the pitch!"`,
            fanDelta: 2,
            boardDelta: 0,
            reaction: 'The fans loved seeing you stand up to the rival boss!'
          },
          {
            tone: 'Ice Cool',
            icon: '🧠',
            text: `"Mind games don't win matches — tactics and execution do. I'm completely calm about what ${teamName} can produce."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'Calm authority that impressed both the board and the press.'
          },
          {
            tone: 'Classy',
            icon: '🤝',
            text: `"${oppComment.speaker} is entitled to his opinion. He's a good manager, and we'll respect ${opponentName} while playing our game."`,
            fanDelta: 0,
            boardDelta: 1,
            reaction: 'A dignified answer that took the sting out of the mind games.'
          },
          {
            tone: 'Dismissive',
            icon: '⚡',
            text: `"Honestly, I didn't even read what ${oppComment.speaker} said. It means nothing to us."`,
            fanDelta: 1,
            boardDelta: 0,
            reaction: 'Brushed off effortlessly — reporters scribbled it down immediately.'
          }
        ]
        : [
          {
            tone: 'Warm Respect',
            icon: '🤝',
            text: `"I appreciate ${oppComment.speaker}'s kind words. ${opponentName} are a quality side, so we know this will be a real test."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'Mutual respect between both touchlines went down well.'
          },
          {
            tone: 'Wary of Flattery',
            icon: '🧠',
            text: `"Flattery is nice, but we won't let it make us complacent. ${opponentName} will come out fighting."`,
            fanDelta: 1,
            boardDelta: 1,
            reaction: 'Sharp and focused — keeping your squad switched on.'
          },
          {
            tone: 'Confident',
            icon: '🔥',
            text: `"He's right to respect ${teamName} — when we play at our best, very few teams can stop us."`,
            fanDelta: 2,
            boardDelta: 0,
            reaction: 'Bold self-belief that fired up the home support.'
          },
          {
            tone: 'No Comment',
            icon: '🤐',
            text: `"Nice words, now let's focus on football."`,
            fanDelta: 0,
            boardDelta: 0,
            reaction: 'All business ahead of kickoff.'
          }
        ]
    });
  }

  // Q2: Match Outlook / Derby / Knockout Stake
  const stageCtx = stageName ? `${stageName} of ${competitionName}` : competitionName;
  const venueWord = isHome ? 'in front of your own supporters' : `away at ${opponentName}`;
  const outlookPrompt = rivalryName
    ? `It's the ${rivalryName} against ${opponentName} ${venueWord}! Does a derby like this change how you prepare ${teamName}?`
    : (isKnockout
      ? `Everything is on the line in the ${stageCtx} against ${opponentName}. How are the nerves inside the ${teamName} camp?`
      : (playerPos && oppPos
        ? `${teamName} (Pos ${playerPos}) face ${opponentName} (Pos ${oppPos}) ${venueWord}. What kind of match are you expecting?`
        : `${teamName} face ${opponentName} ${venueWord} in ${stageCtx}. What will it take to come away with victory?`));

  questions.push({
    subject: rivalryName ? rivalryName : (isKnockout ? 'Knockout Pressure' : 'Match Preview'),
    journalist: getJournalist(country),
    prompt: outlookPrompt,
    answers: [
      {
        tone: 'Bold',
        icon: '🔥',
        text: `"We're going out to dominate ${opponentName} and take the win. No fear, full commitment!"`,
        fanDelta: 2,
        boardDelta: 0,
        reaction: 'Supporters roared their approval at your fearless battle cry.'
      },
      {
        tone: 'Tactical',
        icon: '🧠',
        text: `"We've studied ${opponentName}'s shape closely. If we control midfield and stay clinical in the box, we'll get our reward."`,
        fanDelta: 1,
        boardDelta: 1,
        reaction: 'Thoughtful tactical insight that pleased the club hierarchy.'
      },
      {
        tone: 'Cautious',
        icon: '🛡️',
        text: `"${opponentName} deserve huge respect. Keeping it tight at the back will be the foundation of any positive result."`,
        fanDelta: rivalryName ? -1 : 0,
        boardDelta: 1,
        reaction: rivalryName ? 'Some derby fans felt that sounded a bit too cautious.' : 'Pragmatic preparation appreciated by analysts.'
      },
      {
        tone: 'Passionate',
        icon: '⚡',
        text: `"This match is for the fans. Leave everything on the grass for the ${teamName} badge!"`,
        fanDelta: 2,
        boardDelta: 0,
        reaction: 'Pure passion — supporters are already singing your name.'
      }
    ]
  });

  // Q3: Pool of contextual bonus questions (Star player, Injury, Squad/Tactics)
  const bonusPool = [];

  if (starPlayer) {
    bonusPool.push({
      subject: 'Key Player Spotlight',
      journalist: getJournalist(country),
      prompt: `All eyes will be on ${starPlayer} against ${opponentName}. How vital is he to your game plan?`,
      answers: [
        {
          tone: 'Praise Star',
          icon: '⭐',
          text: `"${starPlayer} is a game-changer. Give him half a yard and he can decide any match on his own!"`,
          fanDelta: 1,
          boardDelta: 0,
          reaction: `Fans loved seeing you publicly back ${starPlayer}.`
        },
        {
          tone: 'Team First',
          icon: '🧠',
          text: `"${starPlayer} is fantastic, of course, but ${teamName} is never a one-man team. Everyone has a crucial role."`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'Smart man-management that keeps the entire dressing room united.'
        },
        {
          tone: 'Demand More',
          icon: '🔥',
          text: `"Big players show up in big matches. I expect ${starPlayer} to lead by example out there."`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'Setting high standards — the press admired your demanding edge.'
        },
        {
          tone: 'Play Down',
          icon: '🤝',
          text: `"Let's not put unnecessary pressure on one player. We win and lose together."`,
          fanDelta: 0,
          boardDelta: 0,
          reaction: 'Protective and low-key ahead of kickoff.'
        }
      ]
    });
  }

  if (injuredPlayer) {
    bonusPool.push({
      subject: 'Injury Concerns',
      journalist: getJournalist(country),
      prompt: `With ${injuredPlayer} unavailable through injury, how big a blow is that to ${teamName}'s preparations?`,
      answers: [
        {
          tone: 'Next Man Up',
          icon: '🔥',
          text: `"Injuries happen in football — this is a golden chance for someone else in our squad to step up and shine!"`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'Resilient attitude that lifted morale around the club.'
        },
        {
          tone: 'Honest',
          icon: '🧠',
          text: `"Of course we'll miss ${injuredPlayer}'s quality, but we've adjusted our tactics to stay strong."`,
          fanDelta: 0,
          boardDelta: 1,
          reaction: 'Measured and realistic.'
        },
        {
          tone: 'Frustrated',
          icon: '⚡',
          text: `"The schedule is brutal on players. We need better protection, though we won't use it as an excuse."`,
          fanDelta: 1,
          boardDelta: -1,
          reaction: 'Fans sympathized, though league officials frowned at the jab.'
        },
        {
          tone: 'No Excuses',
          icon: '🛡️',
          text: `"Zero excuses. Eleven players in ${teamName} shirts will walk out ready to compete."`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'Strong mentality praised across the media.'
        }
      ]
    });
  }

  bonusPool.push({
    subject: 'Tactical Approach',
    journalist: getJournalist(country),
    prompt: `${opponentName} will try to disrupt your rhythm ${venueWord}. Will you stick to your usual style or adapt specifically to them?`,
    answers: [
      {
        tone: 'Our Way',
        icon: '🔥',
        text: `"We force opponents to adapt to ${teamName}, not the other way around. We play our identity!"`,
        fanDelta: 2,
        boardDelta: 0,
        reaction: 'Bold conviction that fired up the fanbase.'
      },
      {
        tone: 'Flexible',
        icon: '🧠',
        text: `"Every opponent requires subtle tweaks. We've prepared smart adjustments without losing our core identity."`,
        fanDelta: 1,
        boardDelta: 1,
        reaction: 'A tactician’s answer that pleased the boardroom.'
      },
      {
        tone: 'Counter-Punch',
        icon: '⚡',
        text: `"If ${opponentName} want to push forward and leave space behind, we'll be more than happy to punish them!"`,
        fanDelta: 1,
        boardDelta: 0,
        reaction: 'Intriguing tactical hint that got pundits debating.'
      },
      {
        tone: 'Keep Secrets',
        icon: '🤐',
        text: `"You'll see our plan when the referee blows the whistle."`,
        fanDelta: 0,
        boardDelta: 0,
        reaction: 'Keeping your tactical cards close to your chest.'
      }
    ]
  });

  // Add 1 or 2 bonus questions so each Pre-Match conference is a crisp 3 questions
  const needed = Math.max(1, 3 - questions.length);
  pickUnique(bonusPool, needed).forEach(q => questions.push(q));

  const headline = oppComment
    ? `🎙️ Pre-Match Press Conference: ${oppComment.speaker} Speaks Out Ahead of ${teamName} vs ${opponentName}`
    : (rivalryName
      ? `🎙️ ${rivalryName} Press Conference: ${managerName} Faces the Media Before ${opponentName}`
      : `🎙️ Pre-Match Press Conference: ${teamName} vs ${opponentName}`);

  return {
    id: pressKey,
    pressKey,
    round,
    dateStr,
    category: 'press',
    title: headline,
    summary: oppComment
      ? `${oppComment.speaker} (${opponentName}): ${oppComment.quote} — Attend the pre-match press conference to respond.`
      : `Reporters are waiting to hear ${managerName}'s thoughts ahead of ${teamName}'s ${stageCtx} clash against ${opponentName}.`,
    body: oppComment
      ? `Ahead of ${teamName} vs ${opponentName} (${stageCtx}), opposing manager ${oppComment.speaker} made headlines with his comments: ${oppComment.quote}\n\nJournalists are eager for ${managerName}'s reaction in the pre-match press conference.`
      : `The media room is set ahead of ${teamName}'s upcoming ${stageCtx} encounter against ${opponentName}. Attend the press conference to address tactics, form, and expectations.`,
    isRead: false,
    pressConference: {
      type: 'pre_match',
      title: `Pre-Match Press Conference • ${teamName} vs ${opponentName}`,
      subtitle: `${stageCtx} • ${isHome ? 'Home' : 'Away'}`,
      competitionName: stageCtx,
      opponentComment: oppComment,
      questions,
      attended: false,
      declined: false,
      summaryQuotes: [],
      fanDeltaApplied: 0,
      boardDeltaApplied: 0
    }
  };
}

/**
 * Generates a Post-Match Press Conference right after a League, Cup, European, or Tournament match.
 */
export function generatePostMatchPressConference({
  pressKey,
  teamName,
  managerName = 'Manager',
  opponentName,
  opponentManager = null,
  playerGoals = 0,
  opponentGoals = 0,
  isHome = true,
  competitionName = 'League',
  country = 'England',
  round = 1,
  dateStr = 'Post-Match',
  stageName = null,
  playerRating = 7,
  oppRating = 7,
  topScorerName = null
}) {
  const diff = playerGoals - opponentGoals;
  const result = diff > 0 ? 'win' : (diff < 0 ? 'loss' : 'draw');
  const scoreStr = `${playerGoals}-${opponentGoals}`;
  const oppMgr = normalizeManagerName(opponentManager) || `${opponentName} manager`;
  const stageCtx = stageName ? `${stageName} (${competitionName})` : competitionName;
  const isUpsetWin = result === 'win' && (oppRating - playerRating) >= 1;
  const isShockLoss = result === 'loss' && (playerRating - oppRating) >= 1;
  const isBigWin = diff >= 3;
  const isHeavyLoss = diff <= -3;

  // Opponent manager post-match reaction (~65% chance)
  let oppPostQuote = null;
  if (Math.random() < 0.65) {
    if (result === 'win') {
      oppPostQuote = pickRandom([
        {
          speaker: oppMgr,
          team: opponentName,
          mood: 'bitter',
          moodLabel: '😤 RIVAL REACTION',
          quote: `"Honestly, ${teamName} got lucky today. The ${scoreStr} scoreline flatters ${managerName}'s side — we deserved much more."`
        },
        {
          speaker: oppMgr,
          team: opponentName,
          mood: 'gracious',
          moodLabel: '🤝 RIVAL CREDIT',
          quote: `"Fair play to ${managerName} and ${teamName}. They punished our mistakes and deserved the ${scoreStr} victory."`
        }
      ]);
    } else if (result === 'loss') {
      oppPostQuote = pickRandom([
        {
          speaker: oppMgr,
          team: opponentName,
          mood: 'gloating',
          moodLabel: '🔥 RIVAL JAB',
          quote: `"Our game plan worked to perfection against ${teamName}. ${managerName} simply had no answer for us today!"`
        },
        {
          speaker: oppMgr,
          team: opponentName,
          mood: 'gracious',
          moodLabel: '🤝 RIVAL COMMENT',
          quote: `"${teamName} pushed us hard, and ${managerName} has a good squad, but our quality made the difference in the end."`
        }
      ]);
    } else {
      oppPostQuote = {
        speaker: oppMgr,
        team: opponentName,
        mood: 'draw',
        moodLabel: '⚖️ RIVAL VERDICT',
        quote: `"A ${scoreStr} draw was probably fair, though I actually think ${opponentName} created the clearer openings."`
      };
    }
  }

  const questions = [];

  // Q1: Core Result Verdict
  if (result === 'win') {
    const winPrompt = isBigWin
      ? `What a ruthless ${scoreStr} demolition of ${opponentName}! Was that the complete ${teamName} performance you've been dreaming of?`
      : (isUpsetWin
        ? `A sensational ${scoreStr} upset victory over favorites ${opponentName}! How proud are you of your players right now?`
        : `A valuable ${scoreStr} victory over ${opponentName} in ${stageCtx}. What pleased you most about ${teamName}'s display?`);

    questions.push({
      subject: isBigWin ? 'Emphatic Victory' : (isUpsetWin ? 'Giant-Killing Win' : 'Post-Match Verdict'),
      journalist: getJournalist(country),
      prompt: winPrompt,
      answers: [
        {
          tone: 'Delighted',
          icon: '🔥',
          text: `"The players were magnificent! That's the standard we demand at ${teamName} — and the fans deserved every second of it!"`,
          fanDelta: 2,
          boardDelta: 1,
          reaction: 'Joyful scenes — fans and directors alike loved your pride in the squad.'
        },
        {
          tone: 'Grounded',
          icon: '🧠',
          text: `"A great win, yes, but we stay humble. We'll enjoy tonight and immediately start preparing for the next challenge."`,
          fanDelta: 1,
          boardDelta: 2,
          reaction: 'The boardroom admired your relentless professionalism.'
        },
        {
          tone: 'Perfectionist',
          icon: '⚡',
          text: `"I'm happy with the result, though we can still be even sharper in possession. We never settle."`,
          fanDelta: 0,
          boardDelta: 1,
          reaction: 'High standards — pundits called it a true winner’s mentality.'
        },
        {
          tone: 'Credit Fans',
          icon: '❤️',
          text: `"Credit goes to our supporters — their energy carried the lads over the line today!"`,
          fanDelta: 2,
          boardDelta: 0,
          reaction: 'Supporters adored the heartfelt shout-out.'
        }
      ]
    });
  } else if (result === 'loss') {
    const lossPrompt = isHeavyLoss
      ? `A painful ${scoreStr} defeat to ${opponentName}. Supporters are furious — how do you explain what went wrong out there?`
      : (isShockLoss
        ? `A shock ${scoreStr} loss to ${opponentName} when everyone expected ${teamName} to win. Is this a wake-up call?`
        : `Defeat (${scoreStr}) against ${opponentName} in ${stageCtx}. Where did ${teamName} fall short today?`);

    questions.push({
      subject: isHeavyLoss ? 'Heavy Defeat' : 'Post-Match Fallout',
      journalist: getJournalist(country),
      prompt: lossPrompt,
      answers: [
        {
          tone: 'Take Responsibility',
          icon: '🧠',
          text: `"It wasn't good enough, and as manager I take full responsibility. We will analyze our mistakes and bounce back stronger."`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'Owning the defeat earned respect from both fans and the board.'
        },
        {
          tone: 'Defend Players',
          icon: '🤝',
          text: `"The boys gave everything and the margins went against us. On another day we take our chances and win that match."`,
          fanDelta: 0,
          boardDelta: 0,
          reaction: 'You shielded your dressing room from media criticism.'
        },
        {
          tone: 'Demand Reaction',
          icon: '🔥',
          text: `"Unacceptable performance for a club like ${teamName}. I expect an immediate response on the training pitch tomorrow morning!"`,
          fanDelta: 1,
          boardDelta: 0,
          reaction: 'Supporters appreciated your honesty and fighting spirit.'
        },
        {
          tone: 'Blame Luck/Ref',
          icon: '⚡',
          text: `"Some baffling decisions and terrible luck killed our momentum. The scoreline doesn't reflect the match."`,
          fanDelta: -1,
          boardDelta: -1,
          reaction: 'Critics accused you of making excuses after a defeat.'
        }
      ]
    });
  } else {
    questions.push({
      subject: 'Match Verdict',
      journalist: getJournalist(country),
      prompt: `It finished ${scoreStr} against ${opponentName} ${isHome ? 'at home' : 'away from home'}. Do you view this as a point gained or two points dropped?`,
      answers: [
        {
          tone: 'Wanted More',
          icon: '🔥',
          text: `"Honestly, we created enough to win. ${teamName} always want victory, so it feels like two points dropped."`,
          fanDelta: 1,
          boardDelta: 0,
          reaction: 'Fans liked your ambitious hunger for victories.'
        },
        {
          tone: 'Fair Result',
          icon: '🧠',
          text: `"Both teams fought hard and cancel-out spells happen. We take the point and keep our momentum moving."`,
          fanDelta: 0,
          boardDelta: 1,
          reaction: 'Balanced assessment that went down smoothly.'
        },
        {
          tone: 'Praise Grit',
          icon: '🛡️',
          text: `"We showed real character against a tricky ${opponentName} side. Not losing tough matches matters over a season."`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'A positive spin that kept morale steady.'
        },
        {
          tone: 'Short',
          icon: '🤐',
          text: `"It's a draw. We move on to the next fixture."`,
          fanDelta: 0,
          boardDelta: 0,
          reaction: 'Brief and straight to the point.'
        }
      ]
    });
  }

  // Q2: Opponent Manager Post-Match Reaction (if present)
  if (oppPostQuote) {
    questions.push({
      subject: 'Rival Manager Response',
      journalist: getJournalist(country),
      prompt: `${oppPostQuote.speaker} just told the press: ${oppPostQuote.quote} Any reaction to his comments?`,
      answers: [
        {
          tone: 'Sharp Reply',
          icon: '🔥',
          text: `"The scoreboard tells the real story — ${oppPostQuote.speaker} can say whatever makes him feel better."`,
          fanDelta: 2,
          boardDelta: 0,
          reaction: 'Classic touchline rivalry — fans loved the zinger!'
        },
        {
          tone: 'Classy',
          icon: '🤝',
          text: `"Emotions always run high after 90 minutes. I wish ${oppPostQuote.speaker} and ${opponentName} the best going forward."`,
          fanDelta: 0,
          boardDelta: 1,
          reaction: 'Classy sportsmanship admired by neutral pundits and the board.'
        },
        {
          tone: 'Analytical',
          icon: '🧠',
          text: `"We both saw the match differently, which is football. I only focus on improving ${teamName}."`,
          fanDelta: 0,
          boardDelta: 1,
          reaction: 'Composed and professional.'
        },
        {
          tone: 'Ignore',
          icon: '🤐',
          text: `"I have zero interest in getting into a war of words."`,
          fanDelta: 0,
          boardDelta: 0,
          reaction: 'You shut the drama down on the spot.'
        }
      ]
    });
  }

  // Q3: Standout Performer / Momentum Forward
  if (topScorerName && playerGoals > 0) {
    questions.push({
      subject: 'Star Performer',
      journalist: getJournalist(country),
      prompt: `${topScorerName} was on the scoresheet again today! How pleased are you with his clinical edge?`,
      answers: [
        {
          tone: 'Glowing Praise',
          icon: '⭐',
          text: `"${topScorerName} was unplayable! When he plays with that confidence, he's one of the deadliest players around."`,
          fanDelta: 2,
          boardDelta: 0,
          reaction: `Fans cheered your praise of match-hero ${topScorerName}.`
        },
        {
          tone: 'Team Credit',
          icon: '🧠',
          text: `"Brilliant finish by ${topScorerName}, and full credit to the teammates who created the service for him."`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'Balanced leadership that praised both scorer and creators.'
        },
        {
          tone: 'Keep Hungry',
          icon: '🔥',
          text: `"He did his job well today, and I know he has even more goals in him this season!"`,
          fanDelta: 1,
          boardDelta: 0,
          reaction: 'Keeping your star forward hungry for more.'
        },
        {
          tone: 'Calm',
          icon: '🤝',
          text: `"He works hard in training every day and got his reward."`,
          fanDelta: 0,
          boardDelta: 1,
          reaction: 'Quietly praising hard work behind the scenes.'
        }
      ]
    });
  } else {
    questions.push({
      subject: 'Looking Ahead',
      journalist: getJournalist(country),
      prompt: `Looking ahead to the next fixture, will you be rotating the squad or keeping faith with today's lineup?`,
      answers: [
        {
          tone: 'Trust the XI',
          icon: '🧠',
          text: `"We'll check everyone's fitness and condition first, then pick the strongest eleven to win the next game."`,
          fanDelta: 0,
          boardDelta: 1,
          reaction: 'Measured squad management.'
        },
        {
          tone: 'Squad Depth',
          icon: '🔥',
          text: `"Every player in this squad is fighting for a shirt — competition for places keeps ${teamName} sharp!"`,
          fanDelta: 1,
          boardDelta: 1,
          reaction: 'A healthy competitive message for the dressing room.'
        },
        {
          tone: 'Fresh Legs',
          icon: '⚡',
          text: `"Don't be surprised if we freshen things up. Energy and intensity are non-negotiable."`,
          fanDelta: 1,
          boardDelta: 0,
          reaction: 'Pundits immediately started predicting your next starting XI.'
        },
        {
          tone: 'No Comment',
          icon: '🤐',
          text: `"I'll decide the team closer to matchday."`,
          fanDelta: 0,
          boardDelta: 0,
          reaction: 'Giving nothing away to the next opponent.'
        }
      ]
    });
  }

  const resultWord = result === 'win' ? 'Victory' : (result === 'loss' ? 'Defeat' : 'Draw');

  return {
    id: pressKey,
    pressKey,
    round,
    dateStr,
    category: 'press',
    title: `🎙️ Post-Match Press Conference: ${teamName} ${scoreStr} ${opponentName} (${resultWord})`,
    summary: oppPostQuote
      ? `${oppPostQuote.speaker} (${opponentName}): ${oppPostQuote.quote} — Attend the post-match press conference.`
      : `Journalists are waiting in the media room for ${managerName}'s reaction to the ${scoreStr} ${resultWord.toLowerCase()} against ${opponentName}.`,
    body: oppPostQuote
      ? `Following ${teamName}'s ${scoreStr} ${resultWord.toLowerCase()} against ${opponentName} in ${stageCtx}, rival boss ${oppPostQuote.speaker} remarked: ${oppPostQuote.quote}\n\nAttend the post-match press conference to give your verdict.`
      : `After the final whistle (${teamName} ${scoreStr} ${opponentName} in ${stageCtx}), reporters have assembled for ${managerName}'s post-match thoughts.`,
    isRead: false,
    pressConference: {
      type: 'post_match',
      title: `Post-Match Press Conference • ${teamName} ${scoreStr} ${opponentName}`,
      subtitle: `${stageCtx} • ${resultWord}`,
      competitionName: stageCtx,
      opponentComment: oppPostQuote,
      questions,
      attended: false,
      declined: false,
      summaryQuotes: [],
      fanDeltaApplied: 0,
      boardDeltaApplied: 0
    }
  };
}
