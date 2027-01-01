import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	addNewComments,
	createComment,
	createGoal,
	createMilestone,
	createProject,
	createTask,
	createTasksBulk,
	deleteComment,
	deleteGoal,
	deleteMilestone,
	deleteProject,
	deleteTask,
	getTaskById,
	getTaskByIdForUser,
	getTaskCounts,
	getWorkingActionableProjectStats,
	getWorkingProjectStats,
	readActionableProjects,
	readGoals,
	readMilestones,
	readProjects,
	readTasks,
	searchTasks,
	updateGoal,
	updateMilestone,
	updateProject,
	updateTask,
} from "../storage";

// Helper to create a chainable query result for SELECT queries
const createSelectResult = (result: unknown[] = []) => {
	const whereFn = vi.fn().mockReturnValue({
		groupBy: vi.fn().mockReturnValue({
			orderBy: vi.fn().mockReturnValue(result),
			returning: vi.fn().mockReturnValue(result),
		}),
		orderBy: vi.fn().mockReturnValue({
			limit: vi.fn().mockReturnValue(result),
			returning: vi.fn().mockReturnValue(result),
		}),
		limit: vi.fn().mockReturnValue(result),
		returning: vi.fn().mockReturnValue(result),
	});
	return {
		where: whereFn,
		leftJoin: vi.fn().mockReturnValue({
			where: vi.fn().mockReturnValue({
				groupBy: vi.fn().mockReturnValue({
					orderBy: vi.fn().mockReturnValue(result),
					returning: vi.fn().mockReturnValue(result),
				}),
				limit: vi.fn().mockReturnValue(result),
				returning: vi.fn().mockReturnValue(result),
			}),
		}),
	};
};

const mockDb = {
	select: vi.fn(),
	insert: vi.fn(),
	update: vi.fn(),
	delete: vi.fn(),
	transaction: vi.fn(),
};

vi.mock("../../db", () => ({
	getDb: vi.fn(() => mockDb),
}));

vi.mock("../actions", () => ({
	logAction: vi.fn(),
	getUnreadActionsCount: vi.fn(() => Promise.resolve(0)),
}));

describe("Storage Layer", () => {
	beforeEach(() => {
		vi.clearAllMocks();

		// Default: return empty results for any select query
		mockDb.select.mockReturnValue({
			from: vi.fn(() => createSelectResult([])),
		});
		mockDb.insert.mockReturnValue({
			values: vi.fn(() => ({
				returning: vi.fn(() => []),
			})),
		});
		mockDb.update.mockReturnValue({
			set: vi.fn(() => ({
				where: vi.fn(() => ({
					returning: vi.fn(() => []),
				})),
			})),
		});
		mockDb.delete.mockReturnValue({
			where: vi.fn(() => ({
				returning: vi.fn(() => []),
			})),
		});

		// transaction: calls callback with a tx that supports insert/update/delete
		mockDb.transaction.mockImplementation(
			async (callback: (tx: typeof mockDb) => Promise<unknown>) => {
				return callback(mockDb);
			},
		);
	});

	describe("Task Operations", () => {
		describe("readTasks", () => {
			it("should be a function", () => {
				expect(typeof readTasks).toBe("function");
			});

			it("should accept userId parameter", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => ({
							orderBy: vi.fn(() => []),
						})),
					})),
				});

				await readTasks("user-123");
				expect(mockDb.select).toHaveBeenCalled();
			});
		});

		describe("createTask", () => {
			it("should be a function", () => {
				expect(typeof createTask).toBe("function");
			});

			it("should accept task, userId, actorType, and tokenName", async () => {
				const task = {
					id: "task-1",
					title: "Test Task",
					completed: false,
					status: "todo" as const,
					priority: "p2" as const,
					projectId: null,
					dueDate: null,
					completedAt: null,
					orderNum: 0,
					comments: [],
					createdAt: new Date(),
					updatedAt: new Date(),
				};

				mockDb.insert.mockReturnValueOnce({
					values: vi.fn(() => ({
						returning: vi.fn(() => [{ id: "task-1" }]),
					})),
				});

				await createTask(task, "user-123", "user", undefined);
				expect(mockDb.insert).toHaveBeenCalled();
			});
		});

		describe("createTasksBulk", () => {
			it("should be a function", () => {
				expect(typeof createTasksBulk).toBe("function");
			});

			it("should accept tasksList, userId, actorType, and tokenName", async () => {
				const task1 = {
					id: "task-1",
					title: "Test Task 1",
					completed: false,
					status: "todo" as const,
					priority: "p2" as const,
					projectId: "proj-1",
					parentId: null,
					dueDate: null,
					planDate: null,
					completedAt: null,
					orderNum: 0,
					comments: [],
					createdAt: new Date(),
					updatedAt: new Date(),
				};
				const task2 = {
					id: "task-2",
					title: "Test Task 2",
					completed: false,
					status: "todo" as const,
					priority: "p2" as const,
					projectId: "proj-1",
					parentId: "task-1",
					dueDate: null,
					planDate: null,
					completedAt: null,
					orderNum: 0,
					comments: [],
					createdAt: new Date(),
					updatedAt: new Date(),
				};

				mockDb.insert.mockReturnValue({
					values: vi.fn(() => ({
						returning: vi.fn(() => []),
					})),
				});

				// The project both tasks sit in, which the ownership check reads first
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => [{ id: "proj-1" }]),
					})),
				});

				await createTasksBulk([task1, task2], "user-123", "user", undefined);
				expect(mockDb.insert).toHaveBeenCalled(); // once for tasks
			});
		});

		describe("updateTask", () => {
			it("should be a function", () => {
				expect(typeof updateTask).toBe("function");
			});

			it("should accept id, updates, actorId, actorType, and tokenName", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => [
							{
								title: "Original Task",
								status: "todo",
								completedAt: null,
							},
						]),
					})),
				});
				mockDb.update.mockReturnValueOnce({
					set: vi.fn(() => ({
						where: vi.fn(() => ({
							returning: vi.fn(() => [{ content: "Updated Task" }]),
						})),
					})),
				});

				await updateTask(
					"task-1",
					{ title: "Updated Task" },
					"user-123",
					"user",
					undefined,
				);
				expect(mockDb.update).toHaveBeenCalled();
			});
		});

		describe("deleteTask", () => {
			it("should be a function", () => {
				expect(typeof deleteTask).toBe("function");
			});

			it("should accept id, actorId, actorType, and tokenName", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => [{ title: "Deleted Task" }]),
					})),
				});

				await deleteTask("task-1", "user-123", "user", undefined);
				expect(mockDb.delete).toHaveBeenCalled();
			});
		});

		describe("getTaskById", () => {
			it("should be a function", () => {
				expect(typeof getTaskById).toBe("function");
			});

			it("should return undefined when task not found", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => []),
					})),
				});

				const result = await getTaskById("non-existent");
				expect(result).toBeUndefined();
			});
		});

		describe("getTaskByIdForUser", () => {
			it("should be a function", () => {
				expect(typeof getTaskByIdForUser).toBe("function");
			});

			it("should require both id and userId", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => []),
					})),
				});

				const result = await getTaskByIdForUser("task-1", "user-123");
				expect(result).toBeUndefined();
			});
		});

		describe("searchTasks", () => {
			it("should be a function", () => {
				expect(typeof searchTasks).toBe("function");
			});

			it("should accept userId and filters", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => ({
							orderBy: vi.fn(() => ({
								offset: vi.fn(() => ({
									limit: vi.fn(() => []),
								})),
							})),
						})),
					})),
				});

				await searchTasks("user-123", { priority: ["p1", "p2"] });
				expect(mockDb.select).toHaveBeenCalled();
			});
		});

		describe("getTaskCounts", () => {
			it("should be a function", () => {
				expect(typeof getTaskCounts).toBe("function");
			});

			it("should return inbox and today counts", async () => {
				mockDb.select
					.mockReturnValueOnce({
						from: vi.fn(() => ({
							where: vi.fn(() => [{ value: 5 }]),
						})),
					})
					.mockReturnValueOnce({
						from: vi.fn(() => ({
							where: vi.fn(() => [{ value: 3 }]),
						})),
					})
					.mockReturnValueOnce({
						from: vi.fn(() => ({
							where: vi.fn(() => ({
								groupBy: vi.fn(() => [{ projectId: "p1", value: 2 }]),
							})),
						})),
					});

				const result = await getTaskCounts("user-123");
				expect(result).toEqual({
					backlogCount: 5,
					todayCount: 3,
					projectCounts: { p1: 2 },
				});
			});
		});
	});

	describe("Milestone Operations", () => {
		it("exposes milestone CRUD helpers", async () => {
			expect(typeof readMilestones).toBe("function");
			expect(typeof createMilestone).toBe("function");
			expect(typeof updateMilestone).toBe("function");
			expect(typeof deleteMilestone).toBe("function");

			mockDb.select.mockReturnValueOnce({
				from: vi.fn(() => ({
					where: vi.fn(() => ({
						orderBy: vi.fn(() => []),
					})),
				})),
			});

			await readMilestones("user-123");
			await createMilestone(
				{
					id: "550e8400-e29b-41d4-a716-446655440000",
					title: "Move to Japan",
					description: "Plan the relocation",
					targetDate: new Date("2026-05-01T00:00:00.000Z"),
					createdAt: new Date(),
					updatedAt: new Date(),
				},
				"user-123",
			);
			mockDb.update.mockReturnValueOnce({
				set: vi.fn(() => ({
					where: vi.fn(() => ({
						returning: vi.fn(() => [{ title: "Updated title" }]),
					})),
				})),
			});
			mockDb.delete.mockReturnValueOnce({
				where: vi.fn(() => ({
					returning: vi.fn(() => [{ title: "Updated title" }]),
				})),
			});
			await updateMilestone(
				"550e8400-e29b-41d4-a716-446655440000",
				{ title: "Updated title" },
				"user-123",
			);
			await deleteMilestone("550e8400-e29b-41d4-a716-446655440000", "user-123");

			expect(mockDb.select).toHaveBeenCalled();
			expect(mockDb.insert).toHaveBeenCalled();
			expect(mockDb.update).toHaveBeenCalled();
			expect(mockDb.delete).toHaveBeenCalled();
		});
	});

	describe("Project Reads", () => {
		it("should read actionable projects only", async () => {
			mockDb.select.mockReturnValueOnce({
				from: vi.fn(() => ({
					where: vi.fn(() => ({
						orderBy: vi.fn(() => [
							{
								id: "project-1",
								name: "Project 1",
								color: "#ff0000",
								kind: "project",
								priority: "p2",
								description: null,
								status: "working",
								isFavorite: false,
								goalId: null,
								parentProjectId: null,
								view_type: "list",
								createdAt: new Date("2025-01-01"),
								updatedAt: new Date("2025-01-02"),
							},
						]),
					})),
				})),
			});

			const result = await readActionableProjects("user-123");

			expect(result).toEqual([
				{
					id: "project-1",
					name: "Project 1",
					color: "#ff0000",
					kind: "project",
					priority: "p2",
					description: undefined,
					status: "working",
					isFavorite: false,
					goalId: undefined,
					parentProjectId: undefined,
					viewType: "list",
					createdAt: new Date("2025-01-01"),
					updatedAt: new Date("2025-01-02"),
				},
			]);
		});
	});

	describe("Project Operations", () => {
		describe("readProjects", () => {
			it("should be a function", () => {
				expect(typeof readProjects).toBe("function");
			});

			it("should accept userId parameter", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => ({
							orderBy: vi.fn(() => []),
						})),
					})),
				});

				await readProjects("user-123");
				expect(mockDb.select).toHaveBeenCalled();
			});
		});

		describe("createProject", () => {
			it("should be a function", () => {
				expect(typeof createProject).toBe("function");
			});

			it("should accept project, userId, actorType, and tokenName", async () => {
				const project = {
					id: "project-1",
					name: "Test Project",
					color: "#3b82f6",
					kind: "project" as const,
					priority: "p4" as const,
					status: "working" as const,
					description: undefined,
					isFavorite: false,
					parentId: undefined,
					parentType: undefined as "goal" | "project" | undefined,
					viewType: "list" as const,
					createdAt: new Date(),
					updatedAt: new Date(),
				};

				mockDb.insert.mockReturnValueOnce({
					values: vi.fn(() => ({
						returning: vi.fn(() => [{ id: "project-1" }]),
					})),
				});

				await createProject(project, "user-123", "user", undefined);
				expect(mockDb.insert).toHaveBeenCalled();
			});
		});

		describe("updateProject", () => {
			it("should be a function", () => {
				expect(typeof updateProject).toBe("function");
			});

			it("should accept id, updates, actorId, actorType, and tokenName", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => [{ name: "Project" }]),
					})),
				});
				mockDb.update.mockReturnValueOnce({
					set: vi.fn(() => ({
						where: vi.fn(() => ({
							returning: vi.fn(() => [{ name: "Updated Project" }]),
						})),
					})),
				});

				await updateProject(
					"project-1",
					{ name: "Updated Project" },
					"user-123",
					"user",
					undefined,
				);
				expect(mockDb.update).toHaveBeenCalled();
			});
		});

		describe("deleteProject", () => {
			it("should be a function", () => {
				expect(typeof deleteProject).toBe("function");
			});

			it("should delete associated tasks before deleting project (cascade)", async () => {
				const deleteSpy = vi.fn().mockReturnValue({
					where: vi.fn(() => ({
						returning: vi.fn(() => [{ name: "Deleted Project" }]),
					})),
				});

				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => ({
							limit: vi.fn().mockReturnValue([{ id: "project-1" }]),
						})),
					})),
				});
				mockDb.delete = deleteSpy;

				await deleteProject("project-1", "user-123", "user", undefined);

				expect(deleteSpy).toHaveBeenCalledTimes(2);
			});
		});
	});

	describe("Goal Operations", () => {
		describe("readGoals", () => {
			it("should be a function", () => {
				expect(typeof readGoals).toBe("function");
			});

			it("should accept userId parameter", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => ({
							orderBy: vi.fn(() => []),
						})),
					})),
				});

				await readGoals("user-123");
				expect(mockDb.select).toHaveBeenCalled();
			});
		});

		describe("createGoal", () => {
			it("should be a function", () => {
				expect(typeof createGoal).toBe("function");
			});

			it("should accept goal, userId, actorType, and tokenName", async () => {
				const goal = {
					id: "goal-1",
					name: "Test Goal",
					description: undefined,
					priority: "p2" as const,
					dueDate: undefined,
					color: "#10b981",
					createdAt: new Date(),
					updatedAt: new Date(),
				};

				mockDb.insert.mockReturnValueOnce({
					values: vi.fn(() => ({
						returning: vi.fn(() => [{ id: "goal-1" }]),
					})),
				});

				await createGoal(goal, "user-123", "user", undefined);
				expect(mockDb.insert).toHaveBeenCalled();
			});
		});

		describe("updateGoal", () => {
			it("should be a function", () => {
				expect(typeof updateGoal).toBe("function");
			});

			it("should accept id, updates, actorId, actorType, and tokenName", async () => {
				mockDb.update.mockReturnValueOnce({
					set: vi.fn(() => ({
						where: vi.fn(() => ({
							returning: vi.fn(() => [{ name: "Updated Goal" }]),
						})),
					})),
				});

				await updateGoal(
					"goal-1",
					{ name: "Updated Goal" },
					"user-123",
					"user",
					undefined,
				);
				expect(mockDb.update).toHaveBeenCalled();
			});
		});

		describe("deleteGoal", () => {
			it("should be a function", () => {
				expect(typeof deleteGoal).toBe("function");
			});

			it("should accept id, actorId, actorType, and tokenName", async () => {
				mockDb.delete.mockReturnValueOnce({
					where: vi.fn(() => ({
						returning: vi.fn(() => [{ name: "Deleted Goal" }]),
					})),
				});

				await deleteGoal("goal-1", "user-123", "user", undefined);
				expect(mockDb.delete).toHaveBeenCalled();
			});
		});
	});

	describe("Comment Operations", () => {
		describe("createComment", () => {
			it("should be a function", () => {
				expect(typeof createComment).toBe("function");
			});

			it("should accept taskId and comment", async () => {
				const comment = {
					id: "comment-1",
					content: "Test comment",
					postedAt: new Date(),
				};

				mockDb.insert.mockReturnValueOnce({
					values: vi.fn(() => ({
						returning: vi.fn(() => [{ id: "comment-1" }]),
					})),
				});

				await createComment("task-1", comment);
				expect(mockDb.insert).toHaveBeenCalled();
			});
		});

		describe("deleteComment", () => {
			it("should be a function", () => {
				expect(typeof deleteComment).toBe("function");
			});

			it("should accept taskId, commentId and actorId", async () => {
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => [{ title: "Test task" }]),
					})),
				});
				mockDb.delete.mockReturnValueOnce({
					where: vi.fn(() => ({
						returning: vi.fn(() => [{ id: "comment-1" }]),
					})),
				});

				await deleteComment("task-1", "comment-1", "user-123");
				expect(mockDb.delete).toHaveBeenCalled();
			});
		});

		describe("addNewComments", () => {
			it("should be a function", () => {
				expect(typeof addNewComments).toBe("function");
			});

			it("should accept taskId, newComments, actorId, actorType, and tokenName and add without deleting", async () => {
				// Mock the actor's task, which the access check reads first
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => [{ title: "Test task" }]),
					})),
				});

				// Mock what's already in the DB
				mockDb.select.mockReturnValueOnce({
					from: vi.fn(() => ({
						where: vi.fn(() => [{ id: "comment-kept" }]), // Not sent, and stays
					})),
				});

				const newComments = [
					{ id: "comment-add", content: "New comment", postedAt: new Date() },
				];

				mockDb.delete.mockClear();
				await addNewComments(
					"task-1",
					newComments,
					"user-123",
					"user",
					undefined,
				);

				expect(mockDb.delete).not.toHaveBeenCalled();
				// Assert insert was called for 'comment-add'
				expect(mockDb.insert).toHaveBeenCalled();
			});
		});
	});

	describe("Edge Cases", () => {
		it("should handle empty results gracefully", async () => {
			mockDb.select.mockReturnValueOnce({
				from: vi.fn(() => ({
					where: vi.fn(() => ({
						orderBy: vi.fn(() => []),
					})),
				})),
			});

			const result = await readTasks("user-123");
			expect(result).toEqual([]);
		});

		it("should handle database errors", async () => {
			mockDb.select.mockImplementationOnce(() => {
				throw new Error("Database error");
			});

			await expect(readTasks("user-123")).rejects.toThrow("Database error");
		});
	});

	describe("getWorkingProjectStats", () => {
		it("should be a function", () => {
			expect(typeof getWorkingProjectStats).toBe("function");
		});

		it("should return project stats with correct aggregation for working projects", async () => {
			mockDb.select.mockReturnValueOnce({
				from: vi.fn(() => ({
					leftJoin: vi.fn(() => ({
						where: vi.fn(() => ({
							groupBy: vi.fn(() => ({
								orderBy: vi.fn(() => [
									{
										projectId: "proj-1",
										name: "Project 1",
										color: "#ff0000",
										doneCount: 3,
										inProgressCount: 5,
										backlogCount: 2,
									},
									{
										projectId: "proj-2",
										name: "Project 2",
										color: "#00ff00",
										doneCount: 1,
										inProgressCount: 0,
										backlogCount: 0,
									},
								]),
							})),
						})),
					})),
				})),
			});

			const result = await getWorkingProjectStats("user-123");

			expect(result).toHaveLength(2);
			expect(result[0]).toEqual({
				projectId: "proj-1",
				name: "Project 1",
				color: "#ff0000",
				doneCount: 3,
				inProgressCount: 5,
				backlogCount: 2,
				totalCount: 10,
			});
			expect(result[1]).toEqual({
				projectId: "proj-2",
				name: "Project 2",
				color: "#00ff00",
				doneCount: 1,
				inProgressCount: 0,
				backlogCount: 0,
				totalCount: 1,
			});
		});

		it("should handle projects with zero tasks gracefully", async () => {
			mockDb.select.mockReturnValueOnce({
				from: vi.fn(() => ({
					leftJoin: vi.fn(() => ({
						where: vi.fn(() => ({
							groupBy: vi.fn(() => ({
								orderBy: vi.fn(() => [
									{
										projectId: "proj-empty",
										name: "Empty Project",
										color: "#0000ff",
										doneCount: 0,
										inProgressCount: 0,
										backlogCount: 0,
									},
								]),
							})),
						})),
					})),
				})),
			});

			const result = await getWorkingProjectStats("user-123");

			expect(result).toHaveLength(1);
			expect(result[0]).toEqual({
				projectId: "proj-empty",
				name: "Empty Project",
				color: "#0000ff",
				doneCount: 0,
				inProgressCount: 0,
				backlogCount: 0,
				totalCount: 0,
			});
		});

		it("should filter to only working projects", async () => {
			mockDb.select.mockReturnValueOnce({
				from: vi.fn(() => ({
					leftJoin: vi.fn(() => ({
						where: vi.fn(() => ({
							groupBy: vi.fn(() => ({
								orderBy: vi.fn(() => []),
							})),
						})),
					})),
				})),
			});

			await getWorkingProjectStats("user-123");

			expect(mockDb.select).toHaveBeenCalled();
		});
	});

	describe("getWorkingActionableProjectStats", () => {
		it("should be a function", () => {
			expect(typeof getWorkingActionableProjectStats).toBe("function");
		});

		it("should return project stats for actionable projects", async () => {
			mockDb.select.mockReturnValueOnce({
				from: vi.fn(() => ({
					leftJoin: vi.fn(() => ({
						where: vi.fn(() => ({
							groupBy: vi.fn(() => ({
								orderBy: vi.fn(() => [
									{
										projectId: "proj-actionable",
										name: "Actionable Project",
										color: "#ff0000",
										priority: "p1",
										doneCount: 1,
										inProgressCount: 2,
										backlogCount: 3,
									},
								]),
							})),
						})),
					})),
				})),
			});

			const result = await getWorkingActionableProjectStats("user-123");

			expect(result).toEqual([
				{
					projectId: "proj-actionable",
					name: "Actionable Project",
					color: "#ff0000",
					priority: "p1",
					doneCount: 1,
					inProgressCount: 2,
					backlogCount: 3,
					totalCount: 6,
				},
			]);
		});
	});
});
