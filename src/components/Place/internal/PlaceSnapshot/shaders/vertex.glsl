attribute vec2 aPosition;
varying vec2 vTextureCoord;

uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
uniform vec4 uInputSize;
uniform vec2 uSize;

void main(void) {
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    
    gl_Position = vec4(position, 0.0, 1.0);

    vTextureCoord = aPosition;

}