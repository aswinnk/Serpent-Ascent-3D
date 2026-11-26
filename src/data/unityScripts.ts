export interface UnityScriptDoc {
  id: string;
  filename: string;
  summary: string;
  code: string;
}

/**
 * Modular Unity C# script architecture mirroring the live 3D game engine's
 * component separation: GameManager, DicePhysicsController, PawnController,
 * DynamicCameraRig, and InputController (Unity Input System).
 */
export const UNITY_CSHARP_SCRIPTS: UnityScriptDoc[] = [
  {
    id: 'game-manager',
    filename: 'GameManager.cs',
    summary: 'Turn-based state machine, local multiplayer roster, scoring, and exact-100 rules.',
    code: `using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SerpentAscent
{
    public enum TurnPhase { WaitingForRoll, Charging, Rolling, Moving, TraversingLink, Victory }

    [Serializable]
    public class PlayerProfile
    {
        public string playerName;
        public bool isBot;
        public int currentTile;
        public int score;
        public int laddersClimbed;
        public int snakesHit;
        public PawnController pawn;
    }

    public class GameManager : MonoBehaviour
    {
        [Header("Core References")]
        [SerializeField] private BoardController board;
        [SerializeField] private DicePhysicsController dice;
        [SerializeField] private DynamicCameraRig cameraRig;
        [SerializeField] private List<PlayerProfile> players = new();

        public event Action<int, TurnPhase> OnTurnStateChanged;
        public event Action<PlayerProfile> OnMatchWon;

        public TurnPhase CurrentPhase { get; private set; } = TurnPhase.WaitingForRoll;
        public int ActivePlayerIndex { get; private set; }

        private bool _earnedBonusTurn;

        public void ExecuteDiceThrow(float normalizedPower)
        {
            if (CurrentPhase != TurnPhase.WaitingForRoll && CurrentPhase != TurnPhase.Charging) return;

            CurrentPhase = TurnPhase.Rolling;
            cameraRig.FocusOnDice(dice.transform);
            OnTurnStateChanged?.Invoke(ActivePlayerIndex, CurrentPhase);

            dice.ThrowDice(normalizedPower, HandleDiceSettled);
        }

        private void HandleDiceSettled(int rolledValue)
        {
            PlayerProfile active = players[ActivePlayerIndex];
            _earnedBonusTurn = rolledValue == 6;
            if (_earnedBonusTurn) active.score += 15;

            StartCoroutine(ResolveMovementRoutine(active, rolledValue));
        }

        private IEnumerator ResolveMovementRoutine(PlayerProfile player, int steps)
        {
            CurrentPhase = TurnPhase.Moving;
            cameraRig.FocusOnPawn(player.pawn.transform);
            OnTurnStateChanged?.Invoke(ActivePlayerIndex, CurrentPhase);

            List<int> path = BuildStepPath(player.currentTile, steps);
            foreach (int nextTile in path)
            {
                Vector3 dest = board.GetTileWorldPosition(nextTile);
                yield return player.pawn.HopToPosition(dest);
                player.currentTile = nextTile;
                player.score += 2;
            }

            // Check pawn-to-pawn overlap & separate slots
            board.ResolveTileOccupancy(players, player.currentTile);

            if (player.currentTile == 100)
            {
                player.score += 200;
                CurrentPhase = TurnPhase.Victory;
                cameraRig.FocusOnVictory(board.GetTileWorldPosition(100));
                OnMatchWon?.Invoke(player);
                yield break;
            }

            // Check spatial trigger colliders (Ladder base / Snake head)
            if (board.TryGetTriggerLink(player.currentTile, out BoardLink link))
            {
                CurrentPhase = TurnPhase.TraversingLink;
                OnTurnStateChanged?.Invoke(ActivePlayerIndex, CurrentPhase);

                if (link.isLadder) { player.laddersClimbed++; player.score += 50; }
                else { player.snakesHit++; player.score = Mathf.Max(0, player.score - 25); }

                yield return player.pawn.TraverseCurve(link.waypoints, link.isLadder);
                player.currentTile = link.toTile;
                board.ResolveTileOccupancy(players, player.currentTile);
            }

            AdvanceTurn();
        }

        private List<int> BuildStepPath(int start, int roll)
        {
            var path = new List<int>(roll);
            int target = start + roll;
            if (target <= 100)
            {
                for (int t = start + 1; t <= target; t++) path.Add(t);
            }
            else
            {
                for (int t = start + 1; t <= 100; t++) path.Add(t);
                int overshoot = target - 100;
                for (int b = 1; b <= overshoot; b++) path.Add(100 - b);
            }
            return path;
        }

        private void AdvanceTurn()
        {
            if (!_earnedBonusTurn)
                ActivePlayerIndex = (ActivePlayerIndex + 1) % players.Count;

            _earnedBonusTurn = false;
            CurrentPhase = TurnPhase.WaitingForRoll;
            cameraRig.ReturnToOverview();
            OnTurnStateChanged?.Invoke(ActivePlayerIndex, CurrentPhase);
        }
    }
}`,
  },
  {
    id: 'dice-physics',
    filename: 'DicePhysicsController.cs',
    summary: 'Rigidbody 3D dice throw, board rim collision audio/VFX, and top-face dot-product detection.',
    code: `using System;
using System.Collections;
using UnityEngine;

namespace SerpentAscent
{
    [RequireComponent(typeof(Rigidbody), typeof(BoxCollider))]
    public class DicePhysicsController : MonoBehaviour
    {
        [SerializeField] private Transform throwOrigin;
        [SerializeField] private float minImpulse = 6.5f;
        [SerializeField] private float maxImpulse = 13.5f;
        [SerializeField] private float torqueStrength = 14f;
        [SerializeField] private AudioSource impactAudio;
        [SerializeField] private ParticleSystem impactDust;

        private Rigidbody _rb;
        private bool _isRolling;

        private static readonly (Vector3 localDir, int faceValue)[] FaceNormals =
        {
            (Vector3.up, 1), (Vector3.down, 6),
            (Vector3.forward, 2), (Vector3.back, 5),
            (Vector3.right, 3), (Vector3.left, 4),
        };

        private void Awake() => _rb = GetComponent<Rigidbody>();

        public void ThrowDice(float power, Action<int> onSettled)
        {
            _isRolling = true;
            transform.SetPositionAndRotation(throwOrigin.position, UnityEngine.Random.rotation);
            _rb.linearVelocity = Vector3.zero;
            _rb.angularVelocity = Vector3.zero;

            float force = Mathf.Lerp(minImpulse, maxImpulse, Mathf.Clamp01(power));
            Vector3 dir = (throwOrigin.forward + Vector3.up * 0.42f +
                           throwOrigin.right * UnityEngine.Random.Range(-0.28f, 0.28f)).normalized;

            _rb.AddForce(dir * force, ForceMode.Impulse);
            _rb.AddTorque(UnityEngine.Random.insideUnitSphere * torqueStrength, ForceMode.Impulse);
            StartCoroutine(WaitForSettleRoutine(onSettled));
        }

        private IEnumerator WaitForSettleRoutine(Action<int> onSettled)
        {
            yield return new WaitForSeconds(0.45f);
            float elapsed = 0f;
            while (elapsed < 3.5f && (_rb.linearVelocity.sqrMagnitude > 0.015f ||
                                      _rb.angularVelocity.sqrMagnitude > 0.02f))
            {
                elapsed += Time.fixedDeltaTime;
                yield return new WaitForFixedUpdate();
            }

            _isRolling = false;
            onSettled?.Invoke(ReadTopFaceValue());
        }

        public int ReadTopFaceValue()
        {
            float bestDot = -2f;
            int bestFace = 1;
            foreach (var (localDir, value) in FaceNormals)
            {
                float dot = Vector3.Dot(transform.TransformDirection(localDir), Vector3.up);
                if (dot > bestDot) { bestDot = dot; bestFace = value; }
            }
            return bestFace;
        }

        private void OnCollisionEnter(Collision collision)
        {
            if (!_isRolling) return;
            float intensity = Mathf.Clamp01(collision.relativeVelocity.magnitude / 10f);
            if (intensity < 0.12f) return;

            if (impactAudio != null) impactAudio.PlayOneShot(impactAudio.clip, intensity);
            if (impactDust != null)
            {
                impactDust.transform.position = collision.GetContact(0).point;
                impactDust.Emit(Mathf.RoundToInt(4 + intensity * 6));
            }
        }
    }
}`,
  },
  {
    id: 'pawn-controller',
    filename: 'PawnController.cs',
    summary: 'Parabolic tile hops with squash-and-stretch, spline ladder climb, and serpent descent.',
    code: `using System.Collections;
using UnityEngine;

namespace SerpentAscent
{
    public class PawnController : MonoBehaviour
    {
        [SerializeField] private float hopDuration = 0.26f;
        [SerializeField] private float hopArcHeight = 0.6f;
        [SerializeField] private Transform visualPivot;

        public IEnumerator HopToPosition(Vector3 target)
        {
            Vector3 start = transform.position;
            float elapsed = 0f;

            while (elapsed < hopDuration)
            {
                elapsed += Time.deltaTime;
                float t = Mathf.Clamp01(elapsed / hopDuration);
                float smooth = Mathf.SmoothStep(0f, 1f, t);

                Vector3 pos = Vector3.Lerp(start, target, smooth);
                pos.y += Mathf.Sin(t * Mathf.PI) * hopArcHeight;
                transform.position = pos;

                float stretch = 1f + Mathf.Sin(t * Mathf.PI) * 0.16f;
                float inv = 1f / Mathf.Sqrt(stretch);
                visualPivot.localScale = new Vector3(inv, stretch, inv);
                yield return null;
            }

            transform.position = target;
            yield return LandingSquashRoutine();
        }

        public IEnumerator TraverseCurve(Vector3[] waypoints, bool isLadder)
        {
            float duration = isLadder ? 1.15f : 1.25f;
            float elapsed = 0f;

            while (elapsed < duration)
            {
                elapsed += Time.deltaTime;
                float t = Mathf.Clamp01(elapsed / duration);
                Vector3 pos = EvaluatePolyline(waypoints, t);
                if (isLadder) pos.y += Mathf.Abs(Mathf.Sin(t * Mathf.PI * 8f)) * 0.12f;

                transform.position = pos;
                yield return null;
            }

            transform.position = waypoints[^1];
            yield return LandingSquashRoutine();
        }

        private IEnumerator LandingSquashRoutine()
        {
            float elapsed = 0f;
            const float dur = 0.18f;
            while (elapsed < dur)
            {
                elapsed += Time.deltaTime;
                float p = Mathf.Sin((elapsed / dur) * Mathf.PI);
                float sy = 1f - p * 0.2f;
                float sxz = 1f / Mathf.Sqrt(sy);
                visualPivot.localScale = new Vector3(sxz, sy, sxz);
                yield return null;
            }
            visualPivot.localScale = Vector3.one;
        }

        private static Vector3 EvaluatePolyline(Vector3[] pts, float t)
        {
            float scaled = t * (pts.Length - 1);
            int idx = Mathf.Min(pts.Length - 2, Mathf.FloorToInt(scaled));
            return Vector3.Lerp(pts[idx], pts[idx + 1], scaled - idx);
        }
    }
}`,
  },
  {
    id: 'camera-rig',
    filename: 'DynamicCameraRig.cs',
    summary: 'Exponentially damped dynamic camera tracking with Auto/Overview/Follow/Free presets and shake.',
    code: `using UnityEngine;

namespace SerpentAscent
{
    public enum CameraPreset { Dynamic, Overview, Follow, Free }

    public class DynamicCameraRig : MonoBehaviour
    {
        [SerializeField] private CameraPreset mode = CameraPreset.Dynamic;
        [SerializeField] private float damping = 4.8f;
        [SerializeField] private Vector3 overviewPos = new(0.6f, 15.8f, -15.6f);
        [SerializeField] private Vector3 followOffset = new(4.2f, 9.2f, -8.4f);

        private Transform _focusTransform;
        private Vector3 _targetPos;
        private Vector3 _lookPoint;
        private float _trauma;

        public void CycleMode() => mode = (CameraPreset)(((int)mode + 1) % 4);
        public void FocusOnDice(Transform dice) => _focusTransform = dice;
        public void FocusOnPawn(Transform pawn) => _focusTransform = pawn;
        public void ReturnToOverview() => _focusTransform = null;
        public void FocusOnVictory(Vector3 crownPos) => _lookPoint = crownPos;
        public void AddShake(float amount) => _trauma = Mathf.Clamp01(_trauma + amount);

        public void ApplyManualOrbit(Vector2 stickInput, float zoomInput, float dt)
        {
            if (stickInput.sqrMagnitude < 0.001f && Mathf.Abs(zoomInput) < 0.001f) return;
            mode = CameraPreset.Free;
            transform.RotateAround(_lookPoint, Vector3.up, stickInput.x * 95f * dt);
            transform.position = Vector3.MoveTowards(transform.position, _lookPoint, zoomInput * 10f * dt);
        }

        private void LateUpdate()
        {
            float dt = Time.deltaTime;
            if (mode != CameraPreset.Free)
            {
                bool trackTarget = _focusTransform != null &&
                                   (mode == CameraPreset.Dynamic || mode == CameraPreset.Follow);
                _lookPoint = Vector3.Lerp(_lookPoint, trackTarget ? _focusTransform.position : Vector3.zero,
                                          1f - Mathf.Exp(-damping * dt));
                _targetPos = trackTarget ? _focusTransform.position + followOffset : overviewPos;
                transform.position = Vector3.Lerp(transform.position, _targetPos, 1f - Mathf.Exp(-damping * dt));
            }

            transform.LookAt(_lookPoint);
            if (_trauma > 0.005f)
            {
                transform.position += UnityEngine.Random.insideUnitSphere * (_trauma * _trauma * 0.3f);
                _trauma = Mathf.Max(0f, _trauma - dt * 2.5f);
            }
        }
    }
}`,
  },
  {
    id: 'input-controller',
    filename: 'InputController.cs',
    summary: 'Unified Keyboard & Gamepad Input System binding for roll charge, camera orbit, and mode switching.',
    code: `using UnityEngine;
using UnityEngine.InputSystem;

namespace SerpentAscent
{
    public class InputController : MonoBehaviour
    {
        [SerializeField] private GameManager gameManager;
        [SerializeField] private DynamicCameraRig cameraRig;

        private bool _charging;
        private float _chargeValue;

        private void Update()
        {
            var kb = Keyboard.current;
            var pad = Gamepad.current;

            bool rollPressed = (kb != null && (kb.spaceKey.wasPressedThisFrame || kb.enterKey.wasPressedThisFrame)) ||
                               (pad != null && pad.buttonSouth.wasPressedThisFrame);
            bool rollHeld = (kb != null && (kb.spaceKey.isPressed || kb.enterKey.isPressed)) ||
                            (pad != null && pad.buttonSouth.isPressed);
            bool rollReleased = (kb != null && (kb.spaceKey.wasReleasedThisFrame || kb.enterKey.wasReleasedThisFrame)) ||
                                (pad != null && pad.buttonSouth.wasReleasedThisFrame);

            if (rollPressed && gameManager.CurrentPhase == TurnPhase.WaitingForRoll)
            {
                _charging = true;
                _chargeValue = 0.1f;
            }
            if (_charging && rollHeld)
            {
                _chargeValue = Mathf.PingPong(_chargeValue + Time.deltaTime * 1.4f, 1f);
            }
            if (_charging && rollReleased)
            {
                _charging = false;
                gameManager.ExecuteDiceThrow(_chargeValue);
            }

            if ((kb != null && kb.cKey.wasPressedThisFrame) ||
                (pad != null && (pad.buttonNorth.wasPressedThisFrame || pad.rightShoulder.wasPressedThisFrame)))
            {
                cameraRig.CycleMode();
            }

            Vector2 orbit = Vector2.zero;
            if (kb != null)
            {
                orbit.x += (kb.dKey.isPressed ? 1 : 0) - (kb.aKey.isPressed ? 1 : 0);
                orbit.y += (kb.wKey.isPressed ? 1 : 0) - (kb.sKey.isPressed ? 1 : 0);
            }
            if (pad != null && pad.rightStick.ReadValue().magnitude > 0.15f)
            {
                orbit = pad.rightStick.ReadValue();
            }

            float zoom = 0f;
            if (kb != null) zoom += (kb.eKey.isPressed ? 1 : 0) - (kb.qKey.isPressed ? 1 : 0);
            if (pad != null) zoom += pad.rightTrigger.ReadValue() - pad.leftTrigger.ReadValue();

            cameraRig.ApplyManualOrbit(orbit, zoom, Time.deltaTime);
        }
    }
}`,
  },
];
