// Type check only: the package can be used from CommonJS.
import { Billhorse, type Report } from "billhorse";

export const check = (xml: string): Promise<Report> => new Billhorse({ apiKey: "key" }).validate(xml);
