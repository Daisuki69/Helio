import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeVehicleChaseCamera,
  createDrivingVehicleState,
  findNearestDrivableVehicle,
  stepVehicleDriving,
} from './surfaceVehicleDriving';

describe('surfaceVehicleDriving arcade car/rover physics and collisions', () => {
  it('accelerates, boosts, steers, drifts, and resolves OBB wall collisions cleanly', () => {
    const car = createDrivingVehicleState(0, 0, 0, 0);
    for (let i = 0; i < 40; i++) {
      stepVehicleDriving(
        car,
        { throttle: 1, steer: 0, handbrake: false, boost: true },
        0.02,
        () => 0,
        [],
        [],
        400
      );
    }
    assert.ok(car.speed > 20);
    assert.ok(car.z > 10);
    assert.ok(car.boostFuel < 1);

    const preYaw = car.yaw;
    stepVehicleDriving(
      car,
      { throttle: 0.8, steer: 1, handbrake: true, boost: false },
      0.03,
      () => 0,
      [],
      [],
      400
    );
    assert.notEqual(car.yaw, preYaw);

    const wallCar = createDrivingVehicleState(0, 0, 0, 0);
    wallCar.speed = 24;
    const hitRes = stepVehicleDriving(
      wallCar,
      { throttle: 1, steer: 0, handbrake: false, boost: false },
      0.04,
      () => 0,
      [],
      [{ cx: 0, cz: 3.0, halfW: 5, halfD: 1.5, rotY: 0, baseY: 0, topY: 15 }],
      400
    );
    assert.equal(hitRes.collided, true);
    assert.ok(wallCar.z < 1.5);

    const cam = computeVehicleChaseCamera(car, 0, 0, () => 0);
    assert.ok(cam.camY > car.y + 1.5);
  });

  it('finds closest intact drivable vehicle and ignores destroyed ones', () => {
    const found = findNearestDrivableVehicle(
      0,
      0,
      [
        { index: 0, x: 1, z: 1, destroyed: true, label: 'Wrecked Sedan' },
        { index: 1, x: 4, z: 0, destroyed: false, label: 'Sports Car' },
        { index: 2, x: 12, z: 0, destroyed: false, label: 'Truck' },
      ],
      6.2
    );
    assert.ok(found);
    assert.equal(found.index, 1);
    assert.equal(found.label, 'Sports Car');
  });
});
