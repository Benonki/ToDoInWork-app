import {useCallback, useRef, useState, useMemo} from "react";
import TaskForm from "../TaskForm/TaskForm.jsx";
import "./DayTimeline.css";

const PREDEFINED_COLORS = [
    { id: 1, color: '#4A90E2', name: 'Niebieski' },
    { id: 2, color: '#E25C5C', name: 'Czerwony' },
    { id: 3, color: '#5CE27C', name: 'Zielony' },
    { id: 4, color: '#E2C85C', name: 'Złoty' },
    { id: 5, color: '#9B5CE2', name: 'Fioletowy' }
];

export default function DayTimeline({ date, tasks, onAddTask, onUpdateTask, onDeleteTask }) {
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

    const getTimeFromYPosition = useCallback((yPosition) => {
        if (!timelineRef.current) return 0;
        const rect = timelineRef.current.getBoundingClientRect();
        const relativeY = yPosition - rect.top;
        const totalHeight = rect.height;
        const hoursFloat = (relativeY / totalHeight) * 24;
        const hours = Math.floor(hoursFloat);
        const minutes = Math.round((hoursFloat - hours) * 60);
        return { hours: Math.max(0, Math.min(23, hours)), minutes: Math.min(59, minutes) };
    }, []);

    const formatTimeNumber = (hours, minutes) => {
        const roundedMinutes = Math.round(minutes / 15) * 15;
        let finalHours = hours;
        let finalMinutes = roundedMinutes;

        if (finalMinutes >= 60) {
            finalHours += 1;
            finalMinutes = 0;
        }

        return {
            hours: Math.min(23, finalHours),
            minutes: finalMinutes
        };
    };

    const calculateTaskColumns = useCallback((tasks) => {
        if (!tasks || tasks.length === 0) return { columns: [], taskPositions: {} };

        const sortedTasks = [...tasks].sort((a, b) =>
            new Date(a.startTime) - new Date(b.startTime)
        );

        const columns = [];
        const taskPositions = {};

        sortedTasks.forEach(task => {
            const taskStart = new Date(task.startTime).getTime();
            const taskEnd = new Date(task.endTime).getTime();

            let placed = false;

            for (let col = 0; col < columns.length; col++) {
                const lastTaskInColumn = columns[col][columns[col].length - 1];
                const lastTaskEnd = new Date(lastTaskInColumn.endTime).getTime();

                if (taskStart >= lastTaskEnd) {
                    columns[col].push(task);
                    taskPositions[task._id] = { column: col, totalColumns: columns.length };
                    placed = true;
                    break;
                }
            }

            if (!placed) {
                let overlapsWithAll = true;

                for (let col = 0; col < columns.length; col++) {
                    const hasOverlap = columns[col].some(existingTask => {
                        const existingStart = new Date(existingTask.startTime).getTime();
                        const existingEnd = new Date(existingTask.endTime).getTime();
                        return taskStart < existingEnd && taskEnd > existingStart;
                    });

                    if (!hasOverlap) {
                        columns[col].push(task);
                        taskPositions[task._id] = { column: col, totalColumns: columns.length };
                        placed = true;
                        overlapsWithAll = false;
                        break;
                    }
                }

                if (overlapsWithAll || !placed) {
                    columns.push([task]);

                    Object.keys(taskPositions).forEach(taskId => {
                        taskPositions[taskId].totalColumns = columns.length;
                    });

                    taskPositions[task._id] = {
                        column: columns.length - 1,
                        totalColumns: columns.length
                    };
                }
            }
        });

        return { columns, taskPositions };
    }, []);

    const { taskPositions } = useMemo(() =>
            calculateTaskColumns(tasks),
        [tasks, calculateTaskColumns]
    );

    const getTaskStyle = (task) => {
        const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
        const start = new Date(Math.max(new Date(task.startTime).getTime(), dayStart.getTime()));
        const end = new Date(Math.min(new Date(task.endTime).getTime(), dayEnd.getTime()));
        const startHour = start.getHours() + start.getMinutes() / 60;
        const endHour = end.getTime() === dayEnd.getTime() ? 24 : end.getHours() + end.getMinutes() / 60;
        const duration = endHour - startHour;

        const position = taskPositions[task._id];
        const totalColumns = position ? position.totalColumns : 1;
        const column = position ? position.column : 0;

        const columnWidth = 100 / totalColumns;
        const leftOffset = column * columnWidth;

        return {
            top: `${(startHour / 24) * 100}%`,
            height: `${Math.max(duration / 24 * 100, 0.5)}%`,
            backgroundColor: task.color || '#4A90E2',
            left: `${leftOffset + 0.5}%`,
            width: `${columnWidth - 1}%`
        };
    };

    const handleMouseDown = (e) => {
        if (e.target.closest('.task-block')) return;

        setIsDragging(true);
        setSelectionMode(true);
        const { hours, minutes } = getTimeFromYPosition(e.clientY);
        const rounded = formatTimeNumber(hours, minutes);
        const startTime = { hours: rounded.hours, minutes: rounded.minutes };
        setSelectionStart(startTime);
        setSelectionEnd(startTime);
    };

    const handleMouseMove = (e) => {
        if (!isDragging) return;

        const { hours, minutes } = getTimeFromYPosition(e.clientY);
        const rounded = formatTimeNumber(hours, minutes);
        setSelectionEnd({ hours: rounded.hours, minutes: rounded.minutes });
    };

    const handleMouseUp = () => {
        if (!isDragging) return;
        setIsDragging(false);

        if (selectionStart && selectionEnd) {
            const startMinutes = selectionStart.hours * 60 + selectionStart.minutes;
            const endMinutes = selectionEnd.hours * 60 + selectionEnd.minutes;

            if (Math.abs(endMinutes - startMinutes) >= 15) {
                const [finalStart, finalEnd] = startMinutes <= endMinutes
                    ? [selectionStart, selectionEnd]
                    : [selectionEnd, selectionStart];

                setPrefilledTime({
                    startTime: `${finalStart.hours.toString().padStart(2, '0')}:${finalStart.minutes.toString().padStart(2, '0')}`,
                    endTime: `${finalEnd.hours.toString().padStart(2, '0')}:${finalEnd.minutes.toString().padStart(2, '0')}`
                });

                setEditingTask(null);
                setShowForm(true);
            }
        }

        setTimeout(() => {
            setSelectionMode(false);
            setSelectionStart(null);
            setSelectionEnd(null);
        }, 100);
    };

    const getSelectionStyle = () => {
        if (!selectionMode || !selectionStart || !selectionEnd) return null;

        const startMinutes = selectionStart.hours * 60 + selectionStart.minutes;
        const endMinutes = selectionEnd.hours * 60 + selectionEnd.minutes;

        const topPercent = Math.min(startMinutes, endMinutes) / (24 * 60) * 100;
        const heightPercent = Math.abs(endMinutes - startMinutes) / (24 * 60) * 100;

        return {
            top: `${topPercent}%`,
            height: `${heightPercent}%`,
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

        const taskData = {
            date: dateString,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
            title: formData.title,
            description: formData.description,
            color: formData.color
        };

        setSaving(true);
        try {
            if (editingTask) {
                await onUpdateTask(editingTask._id, taskData);
            } else {
                await onAddTask(taskData);
            }
            setShowForm(false);
            setEditingTask(null);
            setPrefilledTime(null);
        } catch (error) {
            setActionError(error.message || "Nie udało się zapisać zadania.");
        } finally {
            setSaving(false);
        }
    };

    const handleTaskClick = (task) => {
        if (saving) return;
        setEditingTask(task);
        setPrefilledTime(null);
        setShowForm(true);
    };

    const handleDeleteClick = async (taskId, e) => {
        e.stopPropagation();
        if (window.confirm('Czy na pewno chcesz usunąć to zadanie?')) {
            try {
                await onDeleteTask(date.toISOString(), taskId);
            } catch (error) {
                setActionError(error.message || "Nie udało się usunąć zadania.");
            }
        }
    };

    const handleAddButtonClick = () => {
        setEditingTask(null);
        setPrefilledTime(null);
        setShowForm(!showForm);
    };

    return (
        <div className="day-timeline">
            <div className="timeline-header">
                <h3>
                    Zadania na {date.toLocaleDateString('pl-PL', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long'
                })}
                </h3>
                <button
                    className="btn-add"
                    onClick={handleAddButtonClick}
                >
                    {showForm ? 'Zamknij' : '+ Dodaj zadanie'}
                </button>
            </div>

            {actionError && <p className="timeline-error" role="alert">{actionError}</p>}
            {saving && <p role="status">Zapisywanie zadania…</p>}
            {showForm && (
                <TaskForm
                    key={editingTask?._id || (prefilledTime ? `${prefilledTime.startTime}-${prefilledTime.endTime}` : "new")}
                    onSubmit={handleFormSubmit}
                    onCancel={() => {
                        setShowForm(false);
                        setEditingTask(null);
                        setPrefilledTime(null);
                    }}
                    predefinedColors={PREDEFINED_COLORS}
                    initialData={prefilledTime || (editingTask ? {
                        startTime: new Date(editingTask.startTime).toLocaleTimeString('pl-PL', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false
                        }),
                        endTime: new Date(editingTask.endTime).toLocaleTimeString('pl-PL', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false
                        }),
                        title: editingTask.title,
                        description: editingTask.description,
                        color: editingTask.color
                    } : null)}
                />
            )}

            <div
                className="timeline-container"
                ref={timelineRef}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={() => {
                    if (isDragging) {
                        setIsDragging(false);
                        setSelectionMode(false);
                    }
                }}
            >
                <div className="time-labels">
                    {hours.map(hour => (
                        <div key={hour} className="hour-label">
                            {hour.toString().padStart(2, '0')}:00
                        </div>
                    ))}
                </div>

                <div className="timeline-slots">
                    {hours.map(hour => (
                        <div key={hour} className="hour-slot" />
                    ))}

                    <div className="selection-overlay" style={getSelectionStyle()} />

                    <div className="tasks-overlay">
                        {tasks.map((task, index) => (
                            <div
                                key={task._id || index}
                                className="task-block"
                                style={getTaskStyle(task)}
                                onClick={() => handleTaskClick(task)}
                            >
                                <div className="task-content">
                                    <span className="task-time">
                                        {new Date(task.startTime).toLocaleTimeString('pl-PL', {
                                            hour: '2-digit',
                                            minute: '2-digit'
                                        })} - {new Date(task.endTime).toLocaleTimeString('pl-PL', {
                                        hour: '2-digit',
                                        minute: '2-digit'
                                    })}
                                    </span>
                                    <span className="task-title">{task.title}</span>
                                    {task.description && (
                                        <span className="task-desc">{task.description}</span>
                                    )}
                                </div>
                                <button
                                    className="btn-delete"
                                    onClick={(e) => handleDeleteClick(task._id, e)}
                                    title="Usuń zadanie"
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
