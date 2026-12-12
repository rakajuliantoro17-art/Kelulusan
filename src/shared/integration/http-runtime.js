"use strict";

const { createIntegrationRuntime } = require("./runtime-composition");
const { createIntegrationHttpHandler } = require("./http-handler");

/**
 * Compose the injectable runtime with the private POST HTTP boundary.
 * This factory deliberately does not register a serverless route or read
 * environment variables. A deployment must still provide verified adapters.
 */
function createIntegrationHttpRuntime(dependencies = {}, httpOptions = {}) {
  const runtime = createIntegrationRuntime(dependencies);
  const gatewayHttpHandler = createIntegrationHttpHandler({
    gateway: runtime.gateway,
    ...httpOptions
  });

  return Object.freeze({
    gateway: runtime.gateway,
    portalReadModel: runtime.portalReadModel,
    sourceExecution: runtime.sourceExecution,
    gatewayHttpHandler
  });
}

module.exports = { createIntegrationHttpRuntime };
