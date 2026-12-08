import { useState, useCallback } from "react";
import { Link } from "react-router-dom";
import Calendar from "react-calendar";
import MeetingCalendar from "../Meetings/MeetingCalendar";
import DayTimeline from "../../components/DayTimeline/DayTimeline";
import { getTasks, createTask, updateTask, deleteTask } from "../../api/Tasks";
import useRemoteData from "../../hooks/useRemoteData";
import { dateInput } from "../../utils/dates";
import "react-calendar/dist/Calendar.css";
import "./calendar.css";
import "./index.css";

export default function Home() {
  const [selectedDate, setSelectedDate] = useState(new Date());
  const selectedDay = dateInput(selectedDate);
  const loader = useCallback((signal) => getTasks(selectedDay, signal), [selectedDay]);
  const { data, loading, error, reload } = useRemoteData(loader);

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
      <MeetingCalendar day={selectedDay} />
      {error && <div className="home-load-error" role="alert"><p>{error}</p><button type="button" onClick={reload}>Spróbuj ponownie</button></div>}
      {loading && <div className="loading" role="status">Ładowanie zadań…</div>}
      {data && <DayTimeline key={selectedDay} date={selectedDate} tasks={data.tasks || []} onAddTask={handleAddTask} onUpdateTask={handleUpdateTask} onDeleteTask={handleDeleteTask} />}
    </div>
  );
}
