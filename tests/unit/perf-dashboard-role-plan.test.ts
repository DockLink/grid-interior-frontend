import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dashboardQueryPlan } from "../../lib/dashboard/role-queries.ts";

describe("dashboardQueryPlan — each role only loads what its dashboard shows", () => {
  it("super admin: org projects, holds and access requests", () => {
    assert.deepEqual(dashboardQueryPlan("superadmin"), {
      orgProjects: true,
      holdRequests: true,
      accessRequests: true,
      ledProjects: false,
      memberProjects: false,
    });
  });

  it("admin: org projects, holds and access requests", () => {
    assert.deepEqual(dashboardQueryPlan("admin"), {
      orgProjects: true,
      holdRequests: true,
      accessRequests: true,
      ledProjects: false,
      memberProjects: false,
    });
  });

  it("lead: led projects and access requests (for their projects), no org lists", () => {
    assert.deepEqual(dashboardQueryPlan("lead"), {
      orgProjects: false,
      holdRequests: false,
      accessRequests: true,
      ledProjects: true,
      memberProjects: false,
    });
  });

  it("member: only their member projects", () => {
    assert.deepEqual(dashboardQueryPlan("member"), {
      orgProjects: false,
      holdRequests: false,
      accessRequests: false,
      ledProjects: false,
      memberProjects: true,
    });
  });

  it("every role loads the project list its overview cards use", () => {
    // projectOverview: admin/superadmin → org list, lead → led, member → member.
    assert.equal(dashboardQueryPlan("admin").orgProjects, true);
    assert.equal(dashboardQueryPlan("superadmin").orgProjects, true);
    assert.equal(dashboardQueryPlan("lead").ledProjects, true);
    assert.equal(dashboardQueryPlan("member").memberProjects, true);
  });

  it("roles whose attention panel lists holds/access requests load them", () => {
    // attention: admin/superadmin → access + holds; lead → access (own projects).
    for (const role of ["admin", "superadmin"] as const) {
      assert.equal(dashboardQueryPlan(role).holdRequests, true);
      assert.equal(dashboardQueryPlan(role).accessRequests, true);
    }
    assert.equal(dashboardQueryPlan("lead").accessRequests, true);
  });
});
