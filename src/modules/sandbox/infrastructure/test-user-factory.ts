export interface TestSandboxUser {
  readonly id: string;
  readonly email: string;
  readonly username: string;
  readonly displayName: string;
}

export function createTestSandboxUser(index: number): TestSandboxUser {
  const padded = String(index).padStart(3, "0");
  return {
    id: `01950000-0000-7000-8000-000000001${padded}`,
    email: `sandbox-eval-${padded}@sandbox.example.test`,
    username: `sandbox_eval_${padded}`,
    displayName: `Sandbox Evaluator ${padded}`,
  };
}
