import React, { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";import { Activity, BookOpen, Check, ChevronRight, Droplets, Dumbbell, Flame, LogOut, Plus, RotateCcw, ShieldCheck, Users } from "lucide-react";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const today = () => new Date().toLocaleDateString("en-CA");
const PROGRAMS = { hard: { label: "75 HARD", waterOz: 128, workouts: 2, total: 6 }, soft: { label: "75", waterOz: 102, workouts: 1, total: 5 } };
const normalizeProgram = value => value === "soft" ? "soft" : "hard";
const blankLog = (program = "hard") => ({ water_oz: 0, workout1_minutes: 0, workout1_type: "Outdoor walk", workout1_outdoor: true, workout2_minutes: 0, workout2_type: "Strength training", reading_pages: 0, reading_book: "", diet_completed: false, food_notes: "", progress_photo_done: false, progress_photo_path: null, food_photo_paths: [], challenge_program: normalizeProgram(program) });
const programFor = log => PROGRAMS[normalizeProgram(log?.challenge_program)];
const tasksDone = log => { const program = programFor(log); return [Number(log.water_oz) >= program.waterOz, Number(log.workout1_minutes) >= 45 && (normalizeProgram(log.challenge_program) === "soft" || !!log.workout1_outdoor), ...(program.workouts === 2 ? [Number(log.workout2_minutes) >= 45] : []), Number(log.reading_pages) >= 10, !!log.diet_completed, !!log.progress_photo_done || !!log.progress_photo_path].filter(Boolean).length; };
const dayComplete = log => tasksDone(log) === programFor(log).total;

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [groups, setGroups] = useState([]);
  const [activeGroup, setActiveGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [crewMessages, setCrewMessages] = useState([]);
  const [crewReactions, setCrewReactions] = useState([]);
  const [crewActivity, setCrewActivity] = useState([]);
  const [messageDraft, setMessageDraft] = useState("");
  const [crewLoading, setCrewLoading] = useState(false);
  const [groupName, setGroupName] = useState("THE DAILY GRIND");
  const [inviteCode, setInviteCode] = useState("");
  const [tab, setTab] = useState("today");
  const [startDate, setStartDate] = useState(today());
  const [challengeProgram, setChallengeProgram] = useState("hard");
  const [log, setLog] = useState(blankLog());
  const [saveState, setSaveState] = useState("saved");
  const [saveError, setSaveError] = useState("");
  const [celebrating, setCelebrating] = useState(false);
  const celebrationTimerRef = useRef(null);
  const logRef = useRef(log);
  const saveTimerRef = useRef(null);
  const saveQueueRef = useRef(Promise.resolve());
  const saveVersionRef = useRef(0);
  logRef.current = log;
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [photoPreview, setPhotoPreview] = useState("");
  const [foodPreviews, setFoodPreviews] = useState([]);
  const [memberStatus, setMemberStatus] = useState([]);
  const [crewProgressReady, setCrewProgressReady] = useState(false);
  const [crewProgressError, setCrewProgressError] = useState("");
  const [selectedCrewDays, setSelectedCrewDays] = useState({});

useEffect(() => {
  if (!supabase) {
    setLoading(false);
    return;
  }

  let mounted = true;

  supabase.auth.getSession().then(({ data, error }) => {
    if (!mounted) return;
    setSession(data?.session ?? null);
    if (error || !data?.session) setLoading(false);
  });

  const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
    if (!mounted) return;
    setSession(s);
    if (!s) setLoading(false);
  });

  return () => {
    mounted = false;
    listener.subscription.unsubscribe();
  };
}, []);

  useEffect(() => { if (session) bootstrap(); }, [session]);

  async function bootstrap() {
    setLoading(true); setMessage("");
    const uid = session.user.id;
    const selectedProgram = normalizeProgram(session.user.user_metadata?.challenge_program);
    setChallengeProgram(selectedProgram);
    const { data: profile } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (!profile) await supabase.from("profiles").upsert({ id: uid, display_name: displayName || session.user.email?.split("@")[0] || "Member" });
    const { data: memberships, error } = await supabase.from("group_members").select("group_id, start_date, groups(id,name,invite_code,owner_id)").eq("user_id", uid);
    if (error) setMessage(error.message);
    const gs = (memberships || []).map(m => ({ ...m.groups, start_date: m.start_date }));
    setGroups(gs);
    if (gs.length) {
      const selected = gs[0];
      setActiveGroup(selected); setGroupName(selected.name); setStartDate(selected.start_date || today());
      await loadMembers(selected.id);
      await loadCrewWall(selected.id);
    } else { setActiveGroup(null); setMembers([]); }
    await loadLog(selectedProgram);
    setLoading(false);
  }

  async function loadMembers(groupId) {
    const { data, error } = await supabase.from("group_members").select("user_id, start_date, profiles(display_name)").eq("group_id", groupId);
    if (error) { setMessage(error.message); return; }
    setMembers((data || []).map(m => ({ id: m.user_id, name: m.profiles?.display_name || "Member", start_date: m.start_date })));
    const statusFields = "user_id, log_date, completed, tasks_done, day_number, challenge_program, shared_water_oz, shared_workout1_done, shared_workout2_done, shared_reading_done, shared_diet_done, shared_progress_photo_done";
    const { data: statuses, error: statusError } = await supabase.from("group_checkins").select(statusFields).eq("group_id", groupId).order("day_number", { ascending: true });
    if (statusError) {
      const { data: legacyStatuses } = await supabase.from("group_checkins").select("user_id, log_date, completed, tasks_done, day_number").eq("group_id", groupId);
      setMemberStatus(legacyStatuses || []);
      setCrewProgressReady(false);
      setCrewProgressError("Apply the Crew Progress database update to show each standard and water progress.");
      return;
    }
    setMemberStatus(statuses || []);
    setCrewProgressReady(true);
    setCrewProgressError("");
  }

  async function loadCrewWall(groupId) {
    setCrewLoading(true);

    try {
      const [messagesResult, reactionsResult, activityResult] = await Promise.all([
        supabase.from("group_messages").select("*").eq("group_id", groupId).order("created_at", { ascending: false }).limit(30),
        supabase.from("group_reactions").select("*").eq("group_id", groupId),
        supabase.from("group_checkins").select("id, user_id, log_date, completed, tasks_done, day_number, challenge_program").eq("group_id", groupId).order("log_date", { ascending: false }).limit(30)
      ]);

      if (messagesResult.error) throw messagesResult.error;
      if (reactionsResult.error) throw reactionsResult.error;
      if (activityResult.error) throw activityResult.error;

      setCrewMessages(messagesResult.data || []);
      setCrewReactions(reactionsResult.data || []);
      setCrewActivity(activityResult.data || []);
    } catch (err) {
      setMessage(err.message || "Could not load the Crew Wall.");
    } finally {
      setCrewLoading(false);
    }
  }

  async function sendCrewMessage(e) {
    e.preventDefault();
    const body = messageDraft.trim();
    if (!body || !activeGroup || busy) return;

    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.from("group_messages").insert({
        group_id: activeGroup.id,
        user_id: session.user.id,
        body
      });
      if (error) throw error;
      setMessageDraft("");
      await loadCrewWall(activeGroup.id);
    } catch (err) {
      setMessage(err.message || "Could not post your message.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleCrewReaction(messageId, emoji) {
    if (!activeGroup) return;
    const existing = crewReactions.find(reaction =>
      reaction.message_id === messageId &&
      reaction.user_id === session.user.id &&
      reaction.emoji === emoji
    );

    try {
      if (existing) {
        const { error } = await supabase.from("group_reactions").delete()
          .eq("id", existing.id).eq("user_id", session.user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("group_reactions").insert({
          group_id: activeGroup.id,
          message_id: messageId,
          user_id: session.user.id,
          emoji
        });
        if (error) throw error;
      }
      await loadCrewWall(activeGroup.id);
    } catch (err) {
      setMessage(err.message || "Could not update the reaction.");
    }
  }
async function loadLog(program = challengeProgram) {
    const { data } = await supabase.from("daily_logs").select("*").eq("log_date", today()).maybeSingle();
    setLog(data ? { ...blankLog(program), ...data, challenge_program: normalizeProgram(program) } : blankLog(program));
    const { data: rows } = await supabase.from("daily_logs").select("*").order("log_date", { ascending: false }).limit(75);
    setHistory(rows || []);
    if (data?.progress_photo_path) loadPrivatePhoto(data.progress_photo_path, setPhotoPreview);
    if (data?.food_photo_paths?.length) setFoodPreviews(data.food_photo_paths);
  }

  async function listPrivatePhotoPaths(folder) {
    const paths = [];
    let offset = 0;
    while (true) {
      const { data, error } = await supabase.storage.from("private-photos").list(folder, { limit: 100, offset });
      if (error) throw error;
      const items = data || [];
      for (const item of items) {
        const path = folder + "/" + item.name;
        if (item.id == null) paths.push(...await listPrivatePhotoPaths(path));
        else paths.push(path);
      }
      if (items.length < 100) return paths;
      offset += items.length;
    }
  }

  async function resetChallenge() {
    if (busy) return;
    const confirmed = window.confirm("Erase all your saved challenge progress? This permanently deletes your daily logs, private photos, and crew check-ins across every group, then restarts your challenge today. Your account, group memberships, and crew messages will stay. This cannot be undone.");
    if (!confirmed) return;

    setBusy(true);
    setMessage("");
    let progressWasReset = false;
    try {
      const { error } = await supabase.rpc("reset_own_challenge_progress", { p_start_date: today() });
      if (error) throw error;
      progressWasReset = true;

      setStartDate(today());
      setHistory([]);
      setLog(blankLog());
      setPhotoPreview("");
      setFoodPreviews([]);
      setMemberStatus(rows => rows.filter(row => row.user_id !== session.user.id));
      setCrewActivity(rows => rows.filter(row => row.user_id !== session.user.id));
      setSelectedCrewDays({});

      const paths = await listPrivatePhotoPaths(session.user.id);
      for (let i = 0; i < paths.length; i += 100) {
        const { error: photoError } = await supabase.storage.from("private-photos").remove(paths.slice(i, i + 100));
        if (photoError) throw photoError;
      }
      setMessage("Challenge restarted. Your daily logs, photos, and crew check-ins were erased.");
    } catch (err) {
      setMessage(progressWasReset
        ? "Your progress was erased, but some private photos could not be deleted: " + (err.message || "unknown storage error") + ". Use reset again to retry photo cleanup."
        : err.message || "Could not reset your challenge progress.");
    } finally {
      setBusy(false);
    }
  }

  async function loadPrivatePhoto(path, setter) {
    const { data } = await supabase.storage.from("private-photos").createSignedUrl(path, 300);
    if (data?.signedUrl) setter(data.signedUrl);
  }

  async function signIn(e) {
    e.preventDefault(); setBusy(true); setMessage("");
    const result = authMode === "signup"
      ? await supabase.auth.signUp({ email, password, options: { data: { display_name: displayName, challenge_program: challengeProgram } } })
      : await supabase.auth.signInWithPassword({ email, password });
    const { error, data } = result;
    setBusy(false);
    if (error) setMessage(error.message);
    else if (authMode === "signup" && !data.session) setMessage("Check your email to confirm your account, then sign in.");
    else {
      const { error: preferenceError } = await supabase.auth.updateUser({ data: { challenge_program: challengeProgram } });
      if (preferenceError) setMessage(preferenceError.message);
      else { setChallengeProgram(challengeProgram); setMessage(""); }
    }
  }

  
  async function createGroup(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");

    try {
      const { error } = await supabase.rpc(
        "create_group_with_owner",
        {
          group_name: groupName.trim() || "THE DAILY GRIND"
        }
      );

      if (error) throw error;

      await bootstrap();

    } catch (err) {
      setMessage(err.message || "Could not create group.");
    } finally {
      setBusy(false);
    }
  }

  async function joinGroup(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");

    const { error } = await supabase.rpc(
      "join_group_by_code",
      {
        invite_code_input: inviteCode.trim().toUpperCase()
      }
    );

    setBusy(false);

    if (error) {
      setMessage(error.message);
    } else {
      setInviteCode("");
      await bootstrap();
    }
  }


  async function persistLog(snapshot, version = saveVersionRef.current) {
    const operation = async () => {
      const payload = { ...snapshot, challenge_program: normalizeProgram(challengeProgram), user_id: session.user.id, log_date: today(), updated_at: new Date().toISOString() };
      const { error } = await supabase.from("daily_logs").upsert(payload, { onConflict: "user_id,log_date" });
      if (error) throw error;
      if (version === saveVersionRef.current) {
        setSaveError("");
        setSaveState("saved");
      }
    };
    const queuedSave = saveQueueRef.current.catch(() => {}).then(operation);
    saveQueueRef.current = queuedSave;
    return queuedSave;
  }

  function updateLog(patch) {
    const wasComplete = dayComplete(logRef.current);
    const next = { ...logRef.current, ...patch };
    logRef.current = next;
    setLog(next);
    if (!wasComplete && dayComplete(next)) {
      setCelebrating(true);
      clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = setTimeout(() => setCelebrating(false), 3200);
    }
    const version = ++saveVersionRef.current;
    setSaveState("saving");
    setSaveError("");
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      persistLog(next, version).catch(err => {
        if (version === saveVersionRef.current) {
          setSaveState("error");
          setSaveError(err.message || "Could not save your latest change.");
        }
      });
    }, 650);
  }

  async function uploadFile(file, kind) {
    if (!file) return null;
    if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
    if (file.size > 8 * 1024 * 1024) throw new Error("Images must be 8 MB or smaller.");
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${session.user.id}/${today()}/${kind}-${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("private-photos").upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    return path;
  }

  async function saveDay(e) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const payload = { ...log, user_id: session.user.id, log_date: today(), updated_at: new Date().toISOString() };
      const { data, error } = await supabase.from("daily_logs").upsert(payload, { onConflict: "user_id,log_date" }).select().single();
      if (error) throw error;
      if (activeGroup) {
        const offset = Math.floor((new Date(today() + "T12:00:00") - new Date(startDate + "T12:00:00")) / 86400000) + 1;
        const { error: checkinError } = await supabase.from("group_checkins").upsert({
          group_id: activeGroup.id, user_id: session.user.id, log_date: today(),
          completed: dayComplete(data), tasks_done: tasksDone(data), challenge_program: normalizeProgram(challengeProgram), day_number: Math.max(1, Math.min(75, offset)),
          ...(crewProgressReady ? {
            shared_water_oz: Number(data.water_oz) || 0,
            shared_workout1_done: Number(data.workout1_minutes) >= 45 && (normalizeProgram(challengeProgram) === "soft" || !!data.workout1_outdoor),
            shared_workout2_done: Number(data.workout2_minutes) >= 45,
            shared_reading_done: Number(data.reading_pages) >= 10,
            shared_diet_done: !!data.diet_completed,
            shared_progress_photo_done: !!data.progress_photo_done || !!data.progress_photo_path
          } : {})
        }, { onConflict: "group_id,user_id,log_date" });
        if (checkinError) throw checkinError;
      }
      setMessage("Today's progress saved.");
      await loadLog();
      if (activeGroup) await loadMembers(activeGroup.id);
    } catch (err) { setMessage(err.message || "Could not save your progress."); }
    setBusy(false);
  }

  async function handlePhoto(file, kind) {
    if (!file) return;
    setBusy(true); setMessage("");
    try {
      const path = await uploadFile(file, kind);
      if (kind === "progress") {
        await updateLog({ progress_photo_path: path });
        await loadPrivatePhoto(path, setPhotoPreview);
      } else {
        const paths = [...(log.food_photo_paths || []), path];
        await updateLog({ food_photo_paths: paths });
        const urls = await Promise.all(paths.map(async p => {
          const { data } = await supabase.storage.from("private-photos").createSignedUrl(p, 300);
          return data?.signedUrl;
        }));
        setFoodPreviews(urls.filter(Boolean));
      }
      setMessage("Private photo uploaded. Save your day to record the entry.");
    } catch (err) { setMessage(err.message || "Photo upload failed."); }
    setBusy(false);
  }

  async function signOut() { await supabase.auth.signOut(); setGroups([]); setActiveGroup(null); }

  const challengeDay = useMemo(() => Math.max(1, Math.min(75, Math.floor((new Date(today()+"T12:00:00") - new Date(startDate+"T12:00:00")) / 86400000) + 1)), [startDate]);
  const completedDays = history.filter(dayComplete).length;
  const percent = Math.round(completedDays / 75 * 100);

  if (!supabase) return <SetupScreen />;
  if (loading) return <div className="center-screen"><div className="spinner"/><p>LOADING YOUR CHALLENGE</p></div>;
  if (!session) return <main className="auth-wrap"><div className="brand"><span>75</span>.HARD</div><p className="eyebrow">DISCIPLINE / DAILY</p><h1>SHOW UP.<br/><em>EVERY DAY.</em></h1><div className="auth-card"><h2>{authMode === "signup" ? "CREATE YOUR ACCOUNT" : "WELCOME BACK"}</h2><fieldset className="program-picker"><legend>CHOOSE YOUR 75-DAY PROGRAM</legend><label className={challengeProgram === "hard" ? "program-option selected" : "program-option"}><input type="radio" name="challengeProgram" checked={challengeProgram === "hard"} onChange={()=>setChallengeProgram("hard")}/><span><strong>75 HARD</strong><small>128 oz water · two 45-minute workouts, one outdoors</small></span></label><label className={challengeProgram === "soft" ? "program-option selected" : "program-option"}><input type="radio" name="challengeProgram" checked={challengeProgram === "soft"} onChange={()=>setChallengeProgram("soft")}/><span><strong>75</strong><small>102 oz water · one 45-minute workout</small></span></label></fieldset><form onSubmit={signIn}>{authMode === "signup" && <input placeholder="Your name" value={displayName} onChange={e=>setDisplayName(e.target.value)} required/>}<input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" placeholder="Password (at least 8 characters)" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} required/><button className="primary" disabled={busy}>{busy ? "PLEASE WAIT…" : authMode === "signup" ? "CREATE ACCOUNT" : "SIGN IN"} <ChevronRight size={16}/></button></form><button className="text-button" onClick={()=>setAuthMode(authMode==="signup"?"login":"signup")}>{authMode==="signup"?"Already have an account? Sign in":"New here? Create an account"}</button>{message && <p className="notice">{message}</p>}</div><p className="fineprint"><ShieldCheck size={14}/> Your photos are private to your account.</p></main>;

  return <main className="app-shell">
    {celebrating && <div className="celebration" role="status" aria-live="polite"><div className="celebration-card"><span aria-hidden="true">🎉</span><strong>DAY COMPLETE!</strong><span>All six standards done.</span></div><div className="confetti" aria-hidden="true">{Array.from({length:28},(_,i)=><i key={i} style={{"--piece":i}}/>)}</div></div>}
    <header className="topbar"><div><div className="eyebrow">DISCIPLINE / DAILY</div><div className="brand">{challengeProgram === "hard" ? <>75<span>.HARD</span></> : <>75</>}</div></div><button className="icon-button" onClick={signOut} title="Sign out"><LogOut size={18}/></button></header>
    {!activeGroup ? <section className="onboard">
      <div className="hero-card"><p className="eyebrow">YOUR NEXT 75 DAYS</p><h1>NO ZERO<br/><em>DAYS.</em></h1><p>Build your challenge and bring your crew along.</p></div>
      <form className="panel form-stack" onSubmit={createGroup}><h2>CREATE A GROUP</h2><input value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="Group name" required/><button className="primary" disabled={busy}>CREATE GROUP <ChevronRight size={16}/></button></form>
      <form className="panel form-stack" onSubmit={joinGroup}><h2>JOIN A GROUP</h2><input value={inviteCode} onChange={e=>setInviteCode(e.target.value)} placeholder="Enter invite code" required/><button className="secondary" disabled={busy}>JOIN THE CREW</button></form>
      {message && <p className="notice">{message}</p>}
    </section> : <>
      <section className="hero-card">
        <div className="hero-head"><div><p className="eyebrow">YOUR MISSION</p><h1>NO ZERO<br/><em>DAYS.</em></h1></div><div className="progress-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"/><circle className="ring-value" cx="50" cy="50" r="42" style={{strokeDashoffset:264-(264*percent/100)}}/></svg><div><b>{percent}%</b><small>COMPLETE</small></div></div></div>
        <div className="stats"><div><small>DAYS COMPLETED</small><b>{completedDays}</b></div><div><small>DAYS LEFT</small><b>{75-completedDays}</b></div><div><small>TODAY</small><b>{challengeDay}<span>/75</span></b></div></div>
      </section>
      <section className="panel calendar-panel"><div className="section-heading"><div><h2>THE 75 DAY RUN</h2><p>YOUR JOURNEY AT A GLANCE</p></div><span className="tag">DAY {challengeDay}</span></div><div className="calendar">{Array.from({length:75},(_,i)=>{const d=new Date(startDate+"T12:00:00");d.setDate(d.getDate()+i);const key=d.toLocaleDateString("en-CA");const row=history.find(x=>x.log_date===key);const complete=row&&dayComplete(row);return <div key={i} className={`day-dot ${complete?"done":i+1===challengeDay?"current":""}`} title={`Day ${i+1}`}>{complete?<Check size={13}/>:i+1}</div>})}</div><div className="legend"><span><i className="green-dot"/> COMPLETE</span><span><i className="white-dot"/> TODAY</span><span><i className="grey-dot"/> UPCOMING</span></div></section>
      <nav className="tabs"><button className={tab==="today"?"selected":""} onClick={()=>setTab("today")}>TODAY</button><button className={tab==="crew"?"selected":""} onClick={()=>{setTab("crew");if(activeGroup)loadCrewWall(activeGroup.id)}}>THE CREW</button><button className={tab==="history"?"selected":""} onClick={()=>setTab("history")}>HISTORY</button></nav>
      {tab==="today" && <form onSubmit={saveDay} className="daily-form">
        <div className="daily-title"><div><h2>WIN THE DAY.</h2><p>{new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"})}</p></div><div className="score">{tasksDone(log)}/{programFor(log).total} <small>STANDARDS</small></div></div>
        <section className="panel"><div className="section-heading"><div className="task-title"><Droplets/> <h3>01. HYDRATION</h3></div><span className="tag">{programFor(log).waterOz} OZ</span></div><div className="water-total"><b>{log.water_oz}</b><span> / {programFor(log).waterOz} OZ</span></div><div className="bar"><i style={{width:`${Math.min(100,log.water_oz/programFor(log).waterOz*100)}%`}}/></div><div className="quick-add">{[8,16,24,32].map(v=><button type="button" key={v} onClick={()=>updateLog({water_oz:Number(log.water_oz)+v})}>+{v}</button>)}</div><input type="number" min="0" value={log.water_oz} onChange={e=>updateLog({water_oz:Number(e.target.value)})} aria-label="Water ounces"/></section>
        <section className="panel"><div className="task-title"><Dumbbell/><h3>02. MOVEMENT</h3></div><p className="subcopy">{challengeProgram === "hard" ? "TWO 45-MINUTE WORKOUTS · ONE OUTDOORS" : "ONE 45-MINUTE WORKOUT"}</p><div className="field-row"><label>{challengeProgram === "hard" ? "Workout one — outdoors" : "Workout"}<select value={log.workout1_type} onChange={e=>updateLog({workout1_type:e.target.value,workout1_outdoor:["Outdoor walk","Run","Cycle","Hike","Other outdoor"].includes(e.target.value)})}><option>Outdoor walk</option><option>Run</option><option>Cycle</option><option>Hike</option><option>Other outdoor</option>{challengeProgram === "soft" && <><option>Strength training</option><option>Walking</option><option>HIIT</option><option>Yoga</option><option>Other</option></>}</select></label><label>Minutes<input type="number" min="0" value={log.workout1_minutes} onChange={e=>updateLog({workout1_minutes:Number(e.target.value)})}/></label></div>{challengeProgram === "hard" && <><div className="field-row"><label>Workout two<select value={log.workout2_type} onChange={e=>updateLog({workout2_type:e.target.value})}><option>Strength training</option><option>Running</option><option>Walking</option><option>HIIT</option><option>Yoga</option><option>Other</option></select></label><label>Minutes<input type="number" min="0" value={log.workout2_minutes} onChange={e=>updateLog({workout2_minutes:Number(e.target.value)})}/></label></div><p className="hint">The sessions should be at least 3 hours apart.</p></>}</section>
        <section className="panel"><div className="task-title"><BookOpen/><h3>03. KNOWLEDGE</h3></div><p className="subcopy">10 PAGES OF NON-FICTION READING</p><input placeholder="Book title" value={log.reading_book} onChange={e=>updateLog({reading_book:e.target.value})}/><label className="full-label">Pages read<input type="number" min="0" value={log.reading_pages} onChange={e=>updateLog({reading_pages:Number(e.target.value)})}/></label></section>
        <section className="panel"><div className="task-title"><Flame/><h3>04. NUTRITION</h3></div><p className="subcopy">FOLLOW YOUR CHOSEN DIET · NO CHEAT MEALS OR ALCOHOL</p><label className="check-row"><input type="checkbox" checked={log.diet_completed} onChange={e=>updateLog({diet_completed:e.target.checked})}/> I followed my diet today</label><textarea placeholder="Optional private food notes" value={log.food_notes} onChange={e=>updateLog({food_notes:e.target.value})}/></section>
                <section className="panel"><div className="task-title"><h3>05. PERSONAL PHOTO</h3></div><p className="subcopy">MARK THIS STANDARD COMPLETE WHEN YOU HAVE TAKEN YOUR PHOTO</p><label className="check-row"><input type="checkbox" checked={!!log.progress_photo_done || !!log.progress_photo_path} onChange={e=>updateLog({progress_photo_done:e.target.checked, ...(e.target.checked ? {} : {progress_photo_path:null})})}/> I took my progress photo today</label></section>
        <div className="save-row"><button className="primary" disabled={busy}>{busy?"SAVING…":"SAVE TODAY'S PROGRESS"} <ChevronRight size={17}/></button><p className={`autosave-status ${saveState === "error" ? "save-error" : ""}`} role="status">{saveState === "saving" ? "Saving your latest change…" : saveState === "error" ? <>Not saved: {saveError} <button type="button" className="text-button" onClick={() => { setSaveState("saving"); persistLog(log).catch(err => { setSaveState("error"); setSaveError(err.message || "Could not save your latest change."); }); }}>Retry save</button></> : "All changes saved automatically."}</p>{message&&<p className="notice">{message}</p>}</div>
      </form>}
      {tab==="crew" && <section className="panel crew-panel">
        <p className="eyebrow">ACCOUNTABILITY / TOGETHER</p>
        <h2>STRONGER <em>TOGETHER.</em></h2>
        <p className="subcopy">{activeGroup.name}</p>
        <div className="invite"><small>YOUR GROUP INVITE CODE</small><b>{activeGroup.invite_code}</b><button type="button" onClick={()=>navigator.clipboard?.writeText(activeGroup.invite_code)}>COPY CODE</button></div>

        <div className="section-heading crew-section-heading"><h3>THE LEADERBOARD</h3><button type="button" className="secondary" onClick={()=>{loadCrewWall(activeGroup.id);loadMembers(activeGroup.id)}} disabled={crewLoading}>{crewLoading?"REFRESHING…":"REFRESH"}</button></div>
        {members.map(m=>{const rows=memberStatus.filter(s=>s.user_id===m.id);const n=rows.filter(s=>s.completed).length;return <div className="member-row" key={m.id}><div className="avatar">{m.name.slice(0,1).toUpperCase()}</div><div className="member-info"><b>{m.name}{m.id===session.user.id?" (YOU)":""}</b><div className="bar"><i style={{width:(Math.min(100,n/75*100))+"%"}}/></div></div><strong>{n}/75</strong></div>})}
        <p className="hint">Group members can see challenge completion status, per-standard check-ins, and water progress. Food notes and photos stay private.</p>

        <section className="crew-progress-section">
          <div className="section-heading crew-section-heading"><h3>DAILY CREW PROGRESS</h3><span className="subcopy">Tap a day to compare progress</span></div>
          {crewProgressError && <p className="crew-progress-notice">{crewProgressError}</p>}
          {members.map(member=>{
            const rows=memberStatus.filter(row=>row.user_id===member.id);
            const latestDay=Math.max(1,...rows.map(row=>Number(row.day_number)||1));
            const selectedDay=selectedCrewDays[member.id]??latestDay;
            const checkin=rows.find(row=>Number(row.day_number)===selectedDay);
            const water=Number(checkin?.shared_water_oz)||0;
            const checkinProgram=PROGRAMS[normalizeProgram(checkin?.challenge_program)];
            const standards=[
              {key:"water",icon:"💧",label:"Water",done:water>=checkinProgram.waterOz},
              {key:"workout1",icon:"🏃",label:checkinProgram.workouts===2?"Outdoor workout":"Workout",done:!!checkin?.shared_workout1_done},
              ...(checkinProgram.workouts === 2 ? [{key:"workout2",icon:"🏋️",label:"Second workout",done:!!checkin?.shared_workout2_done}] : []),
              {key:"reading",icon:"📖",label:"Reading",done:!!checkin?.shared_reading_done},
              {key:"diet",icon:"🥗",label:"Diet",done:!!checkin?.shared_diet_done},
              {key:"photo",icon:"📸",label:"Progress photo",done:!!checkin?.shared_progress_photo_done}
            ];
            return <article className="crew-progress-card" key={member.id}>
              <div className="crew-progress-person"><strong>{member.name}{member.id===session.user.id?" (YOU)":""}</strong><span>DAY {selectedDay} /75 · {checkin?new Date(checkin.log_date+"T12:00:00").toLocaleDateString():"NO CHECK-IN"}</span></div>
              <div className="crew-day-grid" role="group" aria-label={member.name+" 75 day progress"}>
                {Array.from({length:75},(_,index)=>index+1).map(day=>{
                  const entry=rows.find(row=>Number(row.day_number)===day);
                  const done=entry&&Number(entry.tasks_done)>=PROGRAMS[normalizeProgram(entry.challenge_program)].total;
                  const partial=entry&&Number(entry.tasks_done)>0&&!done;
                  const state=done?"complete":partial?"partial":entry?"started":"empty";
                  const entryGoal=entry?PROGRAMS[normalizeProgram(entry.challenge_program)].total:6;
                  const detail=entry?(entry.tasks_done+" of "+entryGoal+" standards, "+(entry.shared_water_oz||0)+" ounces water"):"no check-in";
                  return <button type="button" key={day} className={"crew-day "+state+(selectedDay===day?" selected":"")} aria-label={"Day "+day+": "+detail} title={"Day "+day+(entry?" · "+entry.tasks_done+"/"+entryGoal:" · no check-in")} onClick={()=>setSelectedCrewDays(current=>({...current,[member.id]:day}))}>{day}</button>;
                })}
              </div>
              <div className="crew-standard-grid">
                {standards.map(item=><div key={item.key} className={"crew-standard "+(item.done?"done":"")} title={item.label} aria-label={item.label+(item.done?" complete":" incomplete")}><span>{item.icon}</span><small>{item.label}</small></div>)}
              </div>
              <div className="crew-water-progress"><div className="crew-water-label"><span>💧 WATER</span><strong>{water} / {checkinProgram.waterOz} OZ</strong></div><div className="crew-water-track" role="progressbar" aria-label={member.name+" water progress"} aria-valuemin="0" aria-valuemax={checkinProgram.waterOz} aria-valuenow={Math.min(checkinProgram.waterOz,water)}><i style={{width:Math.min(100,water/checkinProgram.waterOz*100)+"%"}}/></div></div>
            </article>;
          })}
        </section>

        <h3>THE CREW WALL</h3>
        <form className="crew-compose" onSubmit={sendCrewMessage}>
          <label htmlFor="crew-message">Message your crew</label>
          <textarea id="crew-message" value={messageDraft} onChange={e=>setMessageDraft(e.target.value)} maxLength={500} rows={3} placeholder="Share an update or encouragement…" required/>
          <div className="crew-compose-footer"><small>{messageDraft.length}/500</small><button className="primary" disabled={busy||!messageDraft.trim()}>{busy?"POSTING…":"POST MESSAGE"}</button></div>
        </form>
        {crewLoading && <p className="subcopy">Loading crew updates…</p>}
        {!crewLoading && crewMessages.length===0 && <p className="subcopy">No messages yet. Start the conversation.</p>}
        <div className="crew-messages">
          {crewMessages.map(post=>{const author=members.find(m=>m.id===post.user_id)?.name||"Crew member";return <article className="crew-post" key={post.id}>
            <div className="crew-message-meta"><strong>{author}</strong><time>{new Date(post.created_at).toLocaleString()}</time></div>
            <p className="crew-message-body">{post.body}</p>
            <div className="crew-reactions">
              {["💪","🔥","👏"].map(emoji=>{const matching=crewReactions.filter(r=>r.message_id===post.id&&r.emoji===emoji);const reacted=matching.some(r=>r.user_id===session.user.id);return <button type="button" key={emoji} className={reacted?"crew-reaction selected":"crew-reaction"} aria-pressed={reacted} onClick={()=>toggleCrewReaction(post.id,emoji)}>{emoji} {matching.length}</button>})}
            </div>
          </article>})}
        </div>

        <h3>RECENT CHECK-INS</h3>
        {crewActivity.length===0 && <p className="subcopy">No group check-ins yet.</p>}
        <div className="crew-activity">
          {crewActivity.slice(0,12).map(checkin=>{const person=members.find(m=>m.id===checkin.user_id)?.name||"Crew member";return <div className="crew-activity-row" key={checkin.id||checkin.user_id+"-"+checkin.log_date}><span><strong>{person}</strong> · Day {checkin.day_number}</span><span>{checkin.completed?"Completed all standards":checkin.tasks_done+"/"+PROGRAMS[normalizeProgram(checkin.challenge_program)].total+" standards"}</span><time>{new Date(checkin.log_date+"T12:00:00").toLocaleDateString()}</time></div>})}
        </div>
      </section>}
      {tab==="history" && <section className="panel"><h2>YOUR ARCHIVE.</h2>{history.length?history.map(row=><div className="history-row" key={row.id}><span>{row.log_date}</span><b className={dayComplete(row)?"green-text":""}>{dayComplete(row)?"COMPLETE":`${tasksDone(row)}/${programFor(row).total}`}</b></div>):<p className="subcopy">Your saved days will appear here.</p>}<label className="full-label">Challenge start date<input type="date" value={startDate} onChange={async e=>{setStartDate(e.target.value);if(activeGroup)await supabase.from("group_members").update({start_date:e.target.value}).eq("group_id",activeGroup.id).eq("user_id",session.user.id)}}/></label><div className="reset-progress"><h3>START OVER</h3><p>Erase your saved logs, private photos, and crew check-ins, then restart from today. Your account and group memberships will remain.</p><button type="button" className="danger-button" onClick={resetChallenge} disabled={busy}><RotateCcw size={15}/>{busy?"RESETTING…":"ERASE PROGRESS & RESTART"}</button></div></section>}
      <p className="privacy-note"><ShieldCheck size={14}/> Private uploads. Shared accountability.</p>
    </>}
    {message && activeGroup && <div className="toast" role="status">{message}</div>}
  </main>;
}

function SetupScreen(){return <main className="center-screen setup"><div className="brand">75<span>.HARD</span></div><h1>ONE LAST SETUP STEP.</h1><p>Add your Supabase project URL and publishable/anon key to a local <code>.env</code> file. See the README for the full deployment guide.</p><p className="notice">The app is not connected to a database yet.</p></main>}
export default App;
