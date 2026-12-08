BEGIN;

-- Remove tag relationships before dropping the tags themselves.
DROP TABLE "_TagToTaskItem";
DROP TABLE "Tag";

-- Remove tags from existing JSONB tasks while preserving task order and fields.
UPDATE "Task"
SET "tasks" = (
    SELECT jsonb_agg(
        CASE
            WHEN jsonb_typeof(item) = 'object' THEN item - 'tags'
            ELSE item
        END
        ORDER BY position
    )
    FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof("tasks") = 'array' THEN "tasks" ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS entries(item, position)
)
WHERE jsonb_typeof("tasks") = 'array'
  AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof("tasks") = 'array' THEN "tasks" ELSE '[]'::jsonb END
      ) AS entries(item)
      WHERE jsonb_typeof(item) = 'object' AND item ? 'tags'
  );

COMMIT;
