precision mediump float;

uniform vec4 uHole;

out vec4 finalColor;

void main()
{
    bool inside =
        gl_FragCoord.x >= uHole.x &&
        gl_FragCoord.x <= uHole.x + uHole.z &&
        gl_FragCoord.y >= uHole.y &&
        gl_FragCoord.y <= uHole.y + uHole.w;

    if (inside) {
        discard;
    }
    finalColor = vec4(0.0, 0.0, 0.0, 0.75);
}
