import { useState, useCallback } from "react";
import { Link } from "react-router-dom";
import Calendar from "react-calendar";
import useMeetingData from "../Meetings/useMeetingData";
import { getDayMeetings } from "../../api/Meetings";
import DayTimeline from "../../components/DayTimeline/DayTimeline";
import { getTasks, createTask, updateTask, deleteTask } from "../../api/Tasks";
import useRemoteData from "../../hooks/useRemoteData";
import { dateInput, dayBounds } from "../../utils/dates";
import "react-calendar/dist/Calendar.css";
import "./calendar.css";
import "./index.css";

export default function Home() {
  const [selectedDate, setSelectedDate] = useState(new Date());
  const selectedDay = dateInput(selectedDate);
  const loader = useCallback((signal) => getTasks(selectedDay, signal), [selectedDay]);
  const { data, loading, error, reload } = useRemoteData(loader);

  const meetingLoader = useCallback((signal) => {
    const { from, to } = dayBounds(selectedDay);
    return getDayMeetings(from, to, signal);
  }, [selectedDay]);
  const { data: meetingData, loading: meetingsLoading, error: meetingsError, refresh: refreshMeetings } = useMeetingData(meetingLoader, 5000);

  async function handleAddTask(taskData) { await createTask(taskData); reload(); }
  async function handleUpdateTask(taskId, taskData) { await updateTask(taskId, taskData); reload(); }
  async function handleDeleteTask(date, taskId) { await deleteTask(date, taskId); reload(); }

  return (
    <div className="home-container">
      <div className="wrapper">
        <Calendar onChange={(value) => value instanceof Date && setSelectedDate(value)} value={selectedDate} locale="pl-PL" />
        <div className="details">
          <h2 className="weekday">{selectedDate.toLocaleDateString("pl-PL", { weekday: "long" })}</h2>
          <h1 className="day">{selectedDate.toLocaleDateString("pl-PL", { day: "numeric", month: "long" })}</h1>
          <p className="year">{selectedDate.getFullYear()}</p>
          <Link className="home-teams-link" to="/teams">Przejdź do planów zespołów</Link>
        </div>
      </div>
      {meetingsError && <div className="home-load-error" role="alert"><p>Nie udało się odświeżyć spotkań: {meetingsError}</p><button type="button" onClick={refreshMeetings}>Spróbuj ponownie</button></div>}
      {meetingsLoading && <p role="status">Ładowanie spotkań…</p>}
      {error && <div className="home-load-error" role="alert"><p>{error}</p><button type="button" onClick={reload}>Spróbuj ponownie</button></div>}
      {loading && <div className="loading" role="status">Ładowanie zadań…</div>}
      {data && <DayTimeline key={selectedDay} date={selectedDate} tasks={data.tasks || []} meetings={meetingData?.meetings || []} onAddTask={handleAddTask} onUpdateTask={handleUpdateTask} onDeleteTask={handleDeleteTask} />}
    </div>
  );
}
