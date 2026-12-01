import { pool } from "../../../backend/client";
import type { CreateTaskBody, Task, UpdateTaskBody } from "./model";

export async function getTasksByBoard(boardId: string): Promise<Task[]> {
	const result = await pool.query(
		`SELECT t.id, t.title, COALESCE(t.description, '') AS description,
				t.position, t.priority, t.list_id AS "listId"
		 FROM tasks t
		 JOIN board_lists bl ON bl.id = t.list_id
		 WHERE bl.board_id = $1
		 ORDER BY t.position`,
		[boardId],
	);

	return result.rows;
}

export async function createTask(
	body: CreateTaskBody,
	userId: string,
): Promise<Task> {
	const result = await pool.query(
		`INSERT INTO tasks (project_id, list_id, number, title, position, created_by)
		 SELECT
			b.project_id,
			bl.id,
			(SELECT COALESCE(MAX(number), 0) + 1 FROM tasks WHERE project_id = b.project_id),
			$2,
			(SELECT COALESCE(MAX(position), 0) + 1 FROM tasks WHERE list_id = bl.id),
			$3
		 FROM board_lists bl
		 JOIN boards b ON b.id = bl.board_id
		 WHERE bl.id = $1
		 RETURNING id, title, COALESCE(description, '') AS description,
				   position, priority, list_id AS "listId"`,
		[body.listId, body.title, userId],
	);

	if (!result.rows[0]) throw new Error("List not found");

	return result.rows[0];
}

export async function updateTask(
	id: string,
	body: UpdateTaskBody,
): Promise<Task | null> {
	const { title, description, priority, position, listId } = body;
	let newPosition = position;
	if (listId) {
		const check = await pool.query(
			`SELECT 1
			 FROM tasks t
			 JOIN board_lists bl ON bl.id = $2::uuid
			 JOIN boards b ON b.id = bl.board_id AND b.project_id = t.project_id
			 WHERE t.id = $1::uuid`,
			[id, listId],
		);
		if (check.rowCount === 0) return null;
		if (newPosition === undefined) {
			const last = await pool.query(
				`SELECT COALESCE(MAX(position), 0) + 1 AS position
				 FROM tasks WHERE list_id = $1::uuid`,
				[listId],
			);
			newPosition = last.rows[0].position;
		}
	}

	const result = await pool.query(
		`UPDATE tasks
		 SET title       = COALESCE($2::text, title),
		     description = COALESCE($3::text, description),
		     priority    = COALESCE($4::task_priority, priority),
		     position    = COALESCE($5::double precision, position),
		     list_id     = COALESCE($6::uuid, list_id),
		     updated_at  = now()
		 WHERE id = $1::uuid
		 RETURNING id, title, COALESCE(description, '') AS description,
		           position, priority, list_id AS "listId"`,
		[
			id,
			title ?? null,
			description ?? null,
			priority ?? null,
			newPosition ?? null,
			listId ?? null,
		],
	);

	return result.rows[0] ?? null;
}

export async function deleteTask(id: string): Promise<Task | null> {
	const result = await pool.query(
		`DELETE FROM tasks
		 WHERE id = $1
		 RETURNING id, title, COALESCE(description, '') AS description,
				   position, priority, list_id AS "listId"`,
		[id],
	);

	return result.rows[0] ?? null;
}
