"use client";
import { type DatasetFilter, STATES } from "@testabc/shared";
import { PlaceSelect } from "@/components/PlaceSelect/PlaceSelect";

/** The place to run a dataset for. Only the supported states, and null means "all". */
export function PlacePicker({ value, onChange }: { value: DatasetFilter; onChange: (value: DatasetFilter) => void }) {
  return (
    <div className="row filters">
      <PlaceSelect states={STATES} value={{ state: value.state, district: value.district ?? "", pincode: value.pincode ?? "" }}
        onChange={(place) => onChange({
          state: STATES.find((name) => name === place.state) ?? value.state,
          district: place.district || null, pincode: place.pincode || null,
        })} />
    </div>
  );
}
