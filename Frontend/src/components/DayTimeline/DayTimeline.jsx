import { useCallback, useRef, useState, useMemo } from "react";
import TaskForm from "../TaskForm/TaskForm.jsx";
import "./DayTimeline.css";

const PREDEFINED_COLORS = [
    { id: 1, color: '#4A90E2', name: 'Niebieski' },
    { id: 2, color: '#E25C5C', name: 'Czerwony' },
    { id: 3, color: '#5CE27C', name: 'Zielony' },
    { id: 4, color: '#E2C85C', name: 'Złoty' },
    { id: 5, color: '#9B5CE2', name: 'Fioletowy' }
];
const MEETING_COLOR = '#176B70';

function calculateTaskColumns(events) {
    const sorted = [...events].sort((a, b) => new Date(a.startTime) - new Date(b.startTime));
    const columnEnds = [];
    const taskPositions = {};
    for (const event of sorted) {
        const start = new Date(event.startTime).getTime();
        const end = new Date(event.endTime).getTime();
        let column = columnEnds.findIndex(lastEnd => start >= lastEnd);
        if (column === -1) column = columnEnds.length;
        columnEnds[column] = end;
        taskPositions[event.timelineId] = { column };
    }
    for (const position of Object.values(taskPositions)) position.totalColumns = columnEnds.length;
    return taskPositions;
}

export default function DayTimeline({ date, tasks, meetings = [], onAddTask, onUpdateTask, onDeleteTask }) {
    const [showForm, setShowForm] = useState(false);
    const [editingTask, setEditingTask] = useState(null);
    const [selectionMode, setSelectionMode] = useState(false);
    const [selectionStart, setSelectionStart] = useState(null);
    const [selectionEnd, setSelectionEnd] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [prefilledTime, setPrefilledTime] = useState(null);
    const [actionError, setActionError] = useState("");
    const [saving, setSaving] = useState(false);
    const timelineRef = useRef(null);
    const hours = Array.from({ length: 24 }, (_, i) => i);

    const events = useMemo(() => [
        ...tasks.map(task => ({ ...task, isMeeting: false, timelineId: `task:${task._id}` })),
        ...meetings.filter(meeting => !meeting.cancelledAt).map(meeting => ({
            ...meeting,
            title: meeting.partCount > 1 ? `${meeting.title} (część ${meeting.partNumber}/${meeting.partCount})` : meeting.title,
            timelineId: `meeting:${meeting.id}`,
            isMeeting: true,
            color: MEETING_COLOR
        }))
    ], [tasks, meetings]);
    const taskPositions = useMemo(() => calculateTaskColumns(events), [events]);

    const getTimeFromYPosition = useCallback((yPosition) => {
        if (!timelineRef.current) return { hours: 0, minutes: 0 };
        const rect = timelineRef.current.getBoundingClientRect();
        const relativeY = yPosition - rect.top;
        const hoursFloat = Math.max(0, Math.min(24, relativeY / rect.height * 24));
        const hours = Math.floor(hoursFloat);
        const minutes = Math.round((hoursFloat - hours) * 60);
        return { hours: Math.max(0, Math.min(23, hours)), minutes: Math.min(59, minutes) };
    }, []);

    const formatTimeNumber = (hours, minutes) => {
        const roundedMinutes = Math.round(minutes / 15) * 15;
        let finalHours = hours;
        let finalMinutes = roundedMinutes;
        if (finalMinutes >= 60) { finalHours += 1; finalMinutes = 0; }
        return { hours: Math.min(23, finalHours), minutes: finalMinutes };
    };

    const getTaskStyle = (task) => {
        const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
        const start = new Date(Math.max(new Date(task.startTime).getTime(), dayStart.getTime()));
        const end = new Date(Math.min(new Date(task.endTime).getTime(), dayEnd.getTime()));
        const startHour = start.getHours() + start.getMinutes() / 60;
        const endHour = end.getTime() === dayEnd.getTime() ? 24 : end.getHours() + end.getMinutes() / 60;
        const duration = endHour - startHour;
        const position = taskPositions[task.timelineId];
        const totalColumns = position ? position.totalColumns : 1;
        const column = position ? position.column : 0;
        const columnWidth = 100 / totalColumns;
        return {
            top: `${(startHour / 24) * 100}%`,
            height: `${Math.max(duration / 24 * 100, 0.5)}%`,
            backgroundColor: task.isMeeting ? MEETING_COLOR : task.color || '#4A90E2',
            left: `${column * columnWidth + 0.5}%`,
            width: `${Math.max(columnWidth - 1, 0.1)}%`
        };
    };

    const handleMouseDown = (e) => {
        if (e.target.closest('.task-block')) return;
        setIsDragging(true);
        setSelectionMode(true);
        const { hours, minutes } = getTimeFromYPosition(e.clientY);
        const rounded = formatTimeNumber(hours, minutes);
        setSelectionStart(rounded);
        setSelectionEnd(rounded);
    };
    const handleMouseMove = (e) => {
        if (!isDragging) return;
        const { hours, minutes } = getTimeFromYPosition(e.clientY);
        setSelectionEnd(formatTimeNumber(hours, minutes));
    };
    const handleMouseUp = () => {
        if (!isDragging) return;
        setIsDragging(false);
        if (selectionStart && selectionEnd) {
            const startMinutes = selectionStart.hours * 60 + selectionStart.minutes;
            const endMinutes = selectionEnd.hours * 60 + selectionEnd.minutes;
            if (Math.abs(endMinutes - startMinutes) >= 15) {
                const [finalStart, finalEnd] = startMinutes <= endMinutes ? [selectionStart, selectionEnd] : [selectionEnd, selectionStart];
                const format = time => `${String(time.hours).padStart(2, '0')}:${String(time.minutes).padStart(2, '0')}`;
                setPrefilledTime({ startTime: format(finalStart), endTime: format(finalEnd) });
                setEditingTask(null);
                setShowForm(true);
            }
        }
        setTimeout(() => { setSelectionMode(false); setSelectionStart(null); setSelectionEnd(null); }, 100);
    };
    const getSelectionStyle = () => {
        if (!selectionMode || !selectionStart || !selectionEnd) return null;
        const startMinutes = selectionStart.hours * 60 + selectionStart.minutes;
        const endMinutes = selectionEnd.hours * 60 + selectionEnd.minutes;
        return {
            top: `${Math.min(startMinutes, endMinutes) / (24 * 60) * 100}%`,
            height: `${Math.abs(endMinutes - startMinutes) / (24 * 60) * 100}%`,
            display: 'block'
        };
    };

    const handleFormSubmit = async (formData) => {
        if (saving) return;
        setActionError("");
        const year = date.getFullYear();
        const month = date.getMonth();
        const day = date.getDate();
        const [startHours, startMinutes] = formData.startTime.split(':').map(Number);
        const [endHours, endMinutes] = formData.endTime.split(':').map(Number);
        const startTime = new Date(year, month, day, startHours, startMinutes);
        const endTime = new Date(year, month, day, endHours, endMinutes);
        const dateString = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const taskData = { date: dateString, startTime: startTime.toISOString(), endTime: endTime.toISOString(), title: formData.title, description: formData.description, color: formData.color };
        setSaving(true);
        try {
            if (editingTask) await onUpdateTask(editingTask._id, taskData);
            else await onAddTask(taskData);
            setShowForm(false);
            setEditingTask(null);
            setPrefilledTime(null);
        } catch (error) { setActionError(error.message || "Nie udało się zapisać zadania."); }
        finally { setSaving(false); }
    };
    const handleTaskClick = (task) => {
        if (saving || task.isMeeting) return;
        setEditingTask(task);
        setPrefilledTime(null);
        setShowForm(true);
    };
    const handleDeleteClick = async (task, e) => {
        e.stopPropagation();
        if (task.isMeeting) return;
        if (window.confirm('Czy na pewno chcesz usunąć to zadanie?')) {
            try { await onDeleteTask(date.toISOString(), task._id); }
            catch (error) { setActionError(error.message || "Nie udało się usunąć zadania."); }
        }
    };
    const handleAddButtonClick = () => {
        setEditingTask(null);
        setPrefilledTime(null);
        setShowForm(!showForm);
    };
    const timeLabel = value => new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', hour12: false });
    const meetingTeamName = event => event.team?.name || "Zespół usunięty";
    const eventTimeLabel = event => {
        const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
        const start = Math.max(+new Date(event.startTime), +startOfDay);
        const end = Math.min(+new Date(event.endTime), +endOfDay);
        return `${timeLabel(start)} - ${end === +endOfDay ? '24:00' : timeLabel(end)}`;
    };

    return (
        <div className="day-timeline">
            <div className="timeline-header">
                <h3>Zadania na {date.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
                <button className="btn-add" onClick={handleAddButtonClick}>{showForm ? 'Zamknij' : '+ Dodaj zadanie'}</button>
            </div>
            {actionError && <p className="timeline-error" role="alert">{actionError}</p>}
            {saving && <p role="status">Zapisywanie zadania…</p>}
            {showForm && <TaskForm
                key={editingTask?._id || (prefilledTime ? `${prefilledTime.startTime}-${prefilledTime.endTime}` : "new")}
                onSubmit={handleFormSubmit}
                onCancel={() => { setShowForm(false); setEditingTask(null); setPrefilledTime(null); }}
                predefinedColors={PREDEFINED_COLORS}
                initialData={prefilledTime || (editingTask ? {
                    startTime: timeLabel(editingTask.startTime), endTime: timeLabel(editingTask.endTime),
                    title: editingTask.title, description: editingTask.description, color: editingTask.color
                } : null)}
            />}
            <div className="timeline-container" ref={timelineRef} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={() => {
                if (isDragging) { setIsDragging(false); setSelectionMode(false); }
            }}>
                <div className="time-labels">
                    {hours.map(hour => <div key={hour} className="hour-label">{String(hour).padStart(2, '0')}:00</div>)}
                </div>
                <div className="timeline-slots">
                    {hours.map(hour => <div key={hour} className="hour-slot" />)}
                    <div className="selection-overlay" style={getSelectionStyle()} />
                    <div className="tasks-overlay">
                        {events.map(task => (
                            <div key={task.timelineId}
                                className={`task-block${task.isMeeting ? ' meeting-block' : ''}`}
                                style={getTaskStyle(task)}
                                title={task.isMeeting ? `Spotkanie: ${task.title} (${eventTimeLabel(task)}). Zespół: ${meetingTeamName(task)}. Zarządzaj w zakładce Spotkania.` : undefined}
                                onClick={task.isMeeting ? undefined : () => handleTaskClick(task)}>
                                <div className="task-content">
                                    <span className="task-time">{eventTimeLabel(task)}</span>
                                    {task.isMeeting && <span className="meeting-team-name">Zespół: {meetingTeamName(task)}</span>}
                                    <span className="task-title">{task.isMeeting ? `Spotkanie: ${task.title}` : task.title}</span>
                                    {!task.isMeeting && task.description && <span className="task-desc">{task.description}</span>}
                                </div>
                                {!task.isMeeting && <button className="btn-delete" onClick={e => handleDeleteClick(task, e)} title="Usuń zadanie">×</button>}
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
