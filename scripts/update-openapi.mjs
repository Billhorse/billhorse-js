// Replaces openapi.yaml with the published contract of the Billhorse API.
import { writeFileSync } from "node:fs";

const url = "https://billhorse.com/docs/openapi.yaml";
const response = await fetch(url);
if (!response.ok) throw new Error(`${url} answered ${response.status}`);
const text = await response.text();
if (!text.startsWith("openapi:")) throw new Error(`${url} did not return an OpenAPI document`);
writeFileSync(new URL("../openapi.yaml", import.meta.url), text);
